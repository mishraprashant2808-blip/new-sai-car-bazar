import { SupabaseClient } from "@supabase/supabase-js";
import { isValidUuid } from "@/lib/utils";
import { VehicleImage } from "@/types";

export function withDbTimeout<T>(promise: PromiseLike<T>, ms = 8000): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("Database operation timed out")), ms)),
  ]);
}

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";
}

interface ResolveMakeModelInput {
  makeId?: string;
  makeName?: string;
  makeSlug?: string;
  modelId?: string;
  modelName?: string;
  modelSlug?: string;
}

/**
 * Ensures valid UUID foreign keys exist in public.makes and public.models
 * before inserting or updating a vehicle row in Supabase.
 */
export async function resolveOrCreateMakeAndModel(
  client: SupabaseClient,
  input: ResolveMakeModelInput
): Promise<{ makeId: string; modelId: string; makeName: string; modelName: string }> {
  const rawMakeName = (input.makeName || "").trim();
  const rawMakeSlug = (input.makeSlug || (rawMakeName ? toSlug(rawMakeName) : "")).trim();
  let resolvedMakeId = "";
  let resolvedMakeName = rawMakeName;

  // 1. Try existing make by UUID
  if (input.makeId && isValidUuid(input.makeId)) {
    const { data: makeById } = await withDbTimeout(
      client.from("makes").select("id, name").eq("id", input.makeId).maybeSingle()
    );
    if (makeById?.id) {
      resolvedMakeId = makeById.id;
      resolvedMakeName = resolvedMakeName || makeById.name;
    }
  }

  // 2. Try existing make by slug or name
  if (!resolvedMakeId && (rawMakeSlug || rawMakeName)) {
    const { data: makeBySlug } = await withDbTimeout(
      client
        .from("makes")
        .select("id, name")
        .or(
          rawMakeSlug && rawMakeName
            ? `slug.eq.${rawMakeSlug},name.ilike.${rawMakeName}`
            : rawMakeSlug
              ? `slug.eq.${rawMakeSlug}`
              : `name.ilike.${rawMakeName}`
        )
        .limit(1)
        .maybeSingle()
    );
    if (makeBySlug?.id) {
      resolvedMakeId = makeBySlug.id;
      resolvedMakeName = resolvedMakeName || makeBySlug.name;
    }
  }

  // 3. Create make if missing (e.g. Kia, Renault, or newly added brand)
  if (!resolvedMakeId) {
    const nameToCreate = rawMakeName || "Maruti Suzuki";
    const slugToCreate = rawMakeSlug || toSlug(nameToCreate);
    const { data: createdMake, error: makeErr } = await withDbTimeout(
      client
        .from("makes")
        .upsert(
          {
            name: nameToCreate,
            slug: slugToCreate,
            is_active: true,
            sort_order: 20,
          },
          { onConflict: "slug" }
        )
        .select("id, name")
        .single()
    );

    if (makeErr || !createdMake?.id) {
      throw new Error(`Unable to resolve vehicle make "${nameToCreate}": ${makeErr?.message || "unknown error"}`);
    }
    resolvedMakeId = createdMake.id;
    resolvedMakeName = createdMake.name;
  }

  // Resolve Model for resolvedMakeId
  const rawModelName = (input.modelName || "").trim() || "Standard";
  const rawModelSlug = (input.modelSlug || toSlug(rawModelName)).trim();
  let resolvedModelId = "";
  let resolvedModelName = rawModelName;

  if (input.modelId && isValidUuid(input.modelId)) {
    const { data: modelById } = await withDbTimeout(
      client
        .from("models")
        .select("id, name, make_id")
        .eq("id", input.modelId)
        .maybeSingle()
    );
    if (modelById?.id && modelById.make_id === resolvedMakeId) {
      resolvedModelId = modelById.id;
      resolvedModelName = rawModelName !== "Standard" ? rawModelName : modelById.name;
    }
  }

  if (!resolvedModelId) {
    const { data: modelBySlug } = await withDbTimeout(
      client
        .from("models")
        .select("id, name")
        .eq("make_id", resolvedMakeId)
        .or(`slug.eq.${rawModelSlug},name.ilike.${rawModelName}`)
        .limit(1)
        .maybeSingle()
    );
    if (modelBySlug?.id) {
      resolvedModelId = modelBySlug.id;
      resolvedModelName = modelBySlug.name;
    }
  }

  if (!resolvedModelId) {
    const { data: createdModel, error: modelErr } = await withDbTimeout(
      client
        .from("models")
        .upsert(
          {
            make_id: resolvedMakeId,
            name: rawModelName,
            slug: rawModelSlug,
            is_active: true,
          },
          { onConflict: "make_id,slug" }
        )
        .select("id, name")
        .single()
    );

    if (modelErr || !createdModel?.id) {
      throw new Error(`Unable to resolve vehicle model "${rawModelName}": ${modelErr?.message || "unknown error"}`);
    }
    resolvedModelId = createdModel.id;
    resolvedModelName = createdModel.name;
  }

  return {
    makeId: resolvedMakeId,
    modelId: resolvedModelId,
    makeName: resolvedMakeName,
    modelName: resolvedModelName,
  };
}

/**
 * Replaces a vehicle's rows in vehicle_images with the supplied image list.
 */
export async function syncVehicleImages(
  client: SupabaseClient,
  vehicleId: string,
  images: Array<Partial<VehicleImage> & { image_url: string }>,
  defaultAlt: string
): Promise<VehicleImage[]> {
  const cleanImages = images.filter((img) => img && typeof img.image_url === "string" && img.image_url.trim().length > 0);
  if (cleanImages.length === 0) return [];

  await withDbTimeout(client.from("vehicle_images").delete().eq("vehicle_id", vehicleId));

  const rows = cleanImages.map((img, idx) => ({
    vehicle_id: vehicleId,
    storage_path: img.storage_path || img.image_url,
    image_url: img.image_url.trim(),
    alt_text: img.alt_text || defaultAlt,
    sort_order: idx,
    is_primary: idx === 0,
  }));

  const { data: insertedRows, error } = await withDbTimeout(
    client.from("vehicle_images").insert(rows).select("*")
  );

  if (error || !insertedRows) {
    throw new Error(`Vehicle saved but image metadata insert failed: ${error?.message || "unknown error"}`);
  }

  return insertedRows as VehicleImage[];
}
