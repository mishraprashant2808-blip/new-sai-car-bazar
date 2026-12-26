import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabase } from "@/lib/supabase/client";
import { DataStore } from "@/lib/data/store";
import { getAppropriateCarPhoto } from "@/lib/utils";
import { requireAdminAuth } from "@/lib/adminAuth";
import {
  resolveOrCreateMakeAndModel,
  syncVehicleImages,
  withDbTimeout,
} from "@/lib/supabase/vehicleHelpers";

function getClient() {
  return supabaseAdmin || supabase;
}

// GET /api/admin/vehicles - list all vehicles
export async function GET(req: NextRequest) {
  if (!(await requireAdminAuth(req))) {
    return NextResponse.json(
      { success: false, error: "Unauthorized. Admin credentials required." },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || undefined;

  const client = getClient();
  if (client) {
    try {
      let query = client
        .from("vehicles")
        .select(`
          *,
          make:makes(*),
          model:models(*),
          images:vehicle_images(*)
        `)
        .order("created_at", { ascending: false });

      if (status && status !== "all") {
        query = query.eq("status", status);
      }

      const res = await withDbTimeout(query, 5000);
      if (!res.error && Array.isArray(res.data) && res.data.length > 0) {
        const sorted = res.data.map((v: any) => ({
          ...v,
          images: Array.isArray(v.images)
            ? [...v.images].sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
            : [],
        }));
        return NextResponse.json({ success: true, data: sorted });
      }
    } catch {
      // Fallback to DataStore
    }
  }

  const data = DataStore.getAllVehiclesAdmin();
  return NextResponse.json({ success: true, data });
}

// POST /api/admin/vehicles - add a new vehicle
export async function POST(req: NextRequest) {
  if (!(await requireAdminAuth(req))) {
    return NextResponse.json(
      { success: false, error: "Unauthorized. Admin credentials required." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();

    const makeName = (body.make?.name || body.make_name || "").trim();
    const makeSlug = (body.make?.slug || "").trim();
    const modelName = (body.model?.name || body.model_name || body.variant || "").trim() || "Standard";
    const modelSlug = (body.model?.slug || "").trim();
    const bodyType = body.body_type || "SUV";

    const parsedYear = parseInt(String(body.year ?? "2023"), 10);
    const parsedPrice = Number(body.price ?? 0);
    const parsedMileage = parseInt(String(body.mileage ?? "0"), 10);

    if (!Number.isFinite(parsedYear) || parsedYear < 1990) {
      return NextResponse.json({ success: false, error: "Valid manufacturing year is required." }, { status: 400 });
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      return NextResponse.json({ success: false, error: "Valid vehicle price is required." }, { status: 400 });
    }
    if (!Number.isFinite(parsedMileage) || parsedMileage < 0) {
      return NextResponse.json({ success: false, error: "Valid mileage is required." }, { status: 400 });
    }

    // Preserve uploaded image URL from either top-level field OR images[0]
    const rawPrimaryImage =
      body.image_url ||
      body.imageUrl ||
      (Array.isArray(body.images) ? body.images[0]?.image_url : "") ||
      "";

    const primaryImageUrl =
      rawPrimaryImage && !rawPrimaryImage.includes("photo-1549399542-7e3f8b79c341")
        ? rawPrimaryImage.trim()
        : getAppropriateCarPhoto(makeName, modelName, bodyType);

    const incomingImages: Array<{ image_url: string; storage_path?: string; alt_text?: string }> =
      Array.isArray(body.images) && body.images.length > 0
        ? body.images
            .filter((img: any) => img?.image_url && !img.image_url.includes("photo-1549399542-7e3f8b79c341"))
            .map((img: any) => ({
              image_url: String(img.image_url).trim(),
              storage_path: img.storage_path || String(img.image_url).trim(),
              alt_text: img.alt_text || `${makeName} ${modelName}`.trim(),
            }))
        : [];

    if (incomingImages.length === 0) {
      incomingImages.push({
        image_url: primaryImageUrl,
        storage_path: primaryImageUrl,
        alt_text: `${makeName} ${modelName}`.trim(),
      });
    }

    const baseSlug = `${(makeName || "car").toLowerCase()}-${modelName.toLowerCase()}-${parsedYear}`
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const uniqueSlug = body.slug || `${baseSlug}-${Date.now().toString().slice(-4)}`;
    const stockNumber = body.stock_number || `NSCB-${parsedYear}-${Math.floor(100 + Math.random() * 900)}`;

    // Persist directly to Supabase using admin service role when configured
    const client = supabaseAdmin || getClient();
    if (client) {
      const resolved = await resolveOrCreateMakeAndModel(client, {
        makeId: body.make_id,
        makeName,
        makeSlug,
        modelId: body.model_id,
        modelName,
        modelSlug,
      });

      const vehiclePayload = {
        stock_number: stockNumber,
        slug: uniqueSlug,
        make_id: resolved.makeId,
        model_id: resolved.modelId,
        variant: body.variant || "",
        year: parsedYear,
        price: Math.round(parsedPrice),
        mileage: parsedMileage,
        fuel_type: body.fuel_type || "PETROL",
        transmission: body.transmission || "MANUAL",
        body_type: bodyType,
        color: body.color || "White",
        registration_number: body.registration_number || "",
        registration_year: parseInt(String(body.registration_year || parsedYear), 10) || parsedYear,
        rto_state: body.rto_state || "UP",
        ownership: body.ownership || "1st Owner",
        insurance_validity: body.insurance_validity || "",
        description:
          body.description ||
          `Certified ${parsedYear} ${resolved.makeName} ${resolved.modelName} in excellent condition, verified with multi-point inspection at New Sai Car Bazar.`,
        features: Array.isArray(body.features) ? body.features : [],
        status: body.status || "AVAILABLE",
        is_featured: Boolean(body.is_featured),
        is_new_arrival: Boolean(body.is_new_arrival),
        is_hot_deal: Boolean(body.is_hot_deal),
      };

      const { data: inserted, error: insertErr } = await withDbTimeout(
        client.from("vehicles").insert(vehiclePayload).select("*").single(),
        8000
      );

      if (insertErr || !inserted) {
        console.error("[POST /api/admin/vehicles] Supabase insert error:", insertErr?.message);
        return NextResponse.json(
          {
            success: false,
            error: `Failed to save vehicle to database: ${insertErr?.message || "Unknown database error"}`,
          },
          { status: 500 }
        );
      }

      const savedImages = await syncVehicleImages(
        client,
        inserted.id,
        incomingImages,
        `${resolved.makeName} ${resolved.modelName}`.trim()
      );

      const fullVehicle = {
        ...inserted,
        make: {
          id: resolved.makeId,
          name: resolved.makeName,
          slug: makeSlug || resolved.makeName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          is_active: true,
          sort_order: 20,
        },
        model: {
          id: resolved.modelId,
          make_id: resolved.makeId,
          name: resolved.modelName,
          slug: modelSlug || resolved.modelName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          is_active: true,
        },
        images: savedImages,
      };

      DataStore.addVehicle(fullVehicle);

      try {
        revalidatePath("/");
        revalidatePath("/inventory");
        revalidatePath(`/inventory/${fullVehicle.slug}`);
        revalidatePath("/sitemap.xml");
      } catch {
        // Non-blocking in non-request contexts
      }

      return NextResponse.json({ success: true, data: fullVehicle }, { status: 201 });
    }

    // Fallback when Supabase is not configured in environment
    const newVehicle = DataStore.addVehicle({
      ...body,
      stock_number: stockNumber,
      slug: uniqueSlug,
      year: parsedYear,
      price: Math.round(parsedPrice),
      mileage: parsedMileage,
      image_url: primaryImageUrl,
      images: incomingImages.map((img, idx) => ({
        id: `img-${Date.now()}-${idx}`,
        vehicle_id: "new",
        storage_path: img.storage_path || img.image_url,
        image_url: img.image_url,
        alt_text: img.alt_text || `${makeName} ${modelName}`,
        sort_order: idx,
        is_primary: idx === 0,
      })),
    });

    return NextResponse.json({ success: true, data: newVehicle }, { status: 201 });
  } catch (err: any) {
    console.error("[POST /api/admin/vehicles] Error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to add vehicle" },
      { status: 500 }
    );
  }
}
