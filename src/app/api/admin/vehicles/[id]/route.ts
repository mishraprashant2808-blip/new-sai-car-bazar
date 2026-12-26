import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { DataStore } from "@/lib/data/store";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabase } from "@/lib/supabase/client";
import { requireAdminAuth } from "@/lib/adminAuth";
import { isValidUuid, sanitizePostgrestValue } from "@/lib/utils";
import {
  resolveOrCreateMakeAndModel,
  syncVehicleImages,
  withDbTimeout,
} from "@/lib/supabase/vehicleHelpers";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const safeId = sanitizePostgrestValue(id);

    const localMatch = DataStore.getVehicleById(id) || DataStore.getVehicleBySlug(id);

    const client = supabaseAdmin || supabase;
    if (client && safeId) {
      try {
        const filterExpr = isValidUuid(safeId)
          ? `id.eq.${safeId},slug.eq.${safeId}`
          : `slug.eq.${safeId}`;

        const query = client
          .from("vehicles")
          .select(`
            *,
            make:makes(*),
            model:models(*),
            images:vehicle_images(*)
          `)
          .or(filterExpr)
          .maybeSingle();

        const { data, error } = await withDbTimeout(query, 5000);

        if (!error && data) {
          if (Array.isArray(data.images)) {
            data.images.sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
          }
          const localTime = localMatch?.updated_at ? new Date(localMatch.updated_at).getTime() : 0;
          const remoteTime = data.updated_at ? new Date(data.updated_at).getTime() : 0;
          if (localMatch && (!data.updated_at || localTime > remoteTime)) {
            return NextResponse.json({ success: true, data: localMatch });
          }
          return NextResponse.json({ success: true, data });
        }
      } catch {
        // Safe fallback
      }
    }

    if (!localMatch) {
      return NextResponse.json(
        { success: false, error: "Vehicle not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: localMatch });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to fetch vehicle" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await requireAdminAuth(request))) {
    return NextResponse.json(
      { success: false, error: "Unauthorized. Admin credentials required." },
      { status: 401 }
    );
  }

  try {
    const { id } = await params;
    const safeId = sanitizePostgrestValue(id);
    const body = await request.json();

    // 1. Update in DataStore cache
    const updatedInStore = DataStore.updateVehicle(id, body);

    // 2. If Supabase is available, sync update to database
    const client = supabaseAdmin;
    let targetSlug = updatedInStore?.slug || safeId;

    if (client) {
      try {
        const dbUpdates: Record<string, any> = {
          updated_at: new Date().toISOString(),
        };

        if (body.make_id || body.make_name || body.make?.name || body.model_name || body.model?.name) {
          const resolved = await resolveOrCreateMakeAndModel(client, {
            makeId: body.make_id,
            makeName: body.make?.name || body.make_name,
            makeSlug: body.make?.slug,
            modelId: body.model_id,
            modelName: body.model?.name || body.model_name || body.variant,
            modelSlug: body.model?.slug,
          });
          dbUpdates.make_id = resolved.makeId;
          dbUpdates.model_id = resolved.modelId;
        }

        if (body.variant !== undefined) dbUpdates.variant = body.variant;
        if (body.year !== undefined && Number.isFinite(Number(body.year))) {
          dbUpdates.year = Math.trunc(Number(body.year));
          dbUpdates.registration_year = Math.trunc(Number(body.year));
        }
        if (body.price !== undefined && Number.isFinite(Number(body.price))) {
          dbUpdates.price = Math.max(0, Number(body.price));
        }
        if (body.mileage !== undefined && Number.isFinite(Number(body.mileage))) {
          dbUpdates.mileage = Math.max(0, Math.trunc(Number(body.mileage)));
        }
        if (body.fuel_type !== undefined) dbUpdates.fuel_type = body.fuel_type;
        if (body.transmission !== undefined) dbUpdates.transmission = body.transmission;
        if (body.body_type !== undefined) dbUpdates.body_type = body.body_type;
        if (body.color !== undefined) dbUpdates.color = body.color;
        if (body.registration_number !== undefined) dbUpdates.registration_number = body.registration_number;
        if (body.ownership !== undefined) dbUpdates.ownership = body.ownership;
        if (body.insurance_validity !== undefined) dbUpdates.insurance_validity = body.insurance_validity;
        if (body.description !== undefined) dbUpdates.description = body.description;
        if (body.features !== undefined) dbUpdates.features = body.features;
        if (body.status !== undefined) dbUpdates.status = body.status;
        if (body.is_featured !== undefined) dbUpdates.is_featured = Boolean(body.is_featured);
        if (body.is_new_arrival !== undefined) dbUpdates.is_new_arrival = Boolean(body.is_new_arrival);
        if (body.is_hot_deal !== undefined) dbUpdates.is_hot_deal = Boolean(body.is_hot_deal);

        const safeSlug = sanitizePostgrestValue(targetSlug);
        const matchExpr = isValidUuid(safeId)
          ? `id.eq.${safeId},slug.eq.${safeSlug}`
          : `slug.eq.${safeSlug}`;

        const updatePromise = client
          .from("vehicles")
          .update(dbUpdates)
          .or(matchExpr)
          .select("id, slug")
          .maybeSingle();

        const { data: updatedDbRow, error: dbError } = await withDbTimeout(updatePromise, 8000);

        if (dbError) {
          console.warn("Supabase update error (cached in store):", dbError.message);
        }

        const dbVehicleId = updatedDbRow?.id || (isValidUuid(safeId) ? safeId : null);
        if (updatedDbRow?.slug) targetSlug = updatedDbRow.slug;

        if (dbVehicleId) {
          const imagesToSync = Array.isArray(body.images) && body.images.length > 0
            ? body.images.filter((img: any) => img?.image_url)
            : body.imageUrl || body.image_url
              ? [{ image_url: body.imageUrl || body.image_url, alt_text: body.variant || "Vehicle Photo" }]
              : [];

          if (imagesToSync.length > 0) {
            await syncVehicleImages(client, dbVehicleId, imagesToSync, body.variant || "Vehicle Photo");
          }
        }
      } catch (err) {
        console.warn("Supabase update sync warning:", err);
      }
    }

    try {
      revalidatePath("/");
      revalidatePath("/inventory");
      revalidatePath(`/inventory/${targetSlug}`);
    } catch {
      // Non-blocking
    }

    return NextResponse.json({
      success: true,
      data: updatedInStore || body,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to update vehicle" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await requireAdminAuth(request))) {
    return NextResponse.json(
      { success: false, error: "Unauthorized. Admin credentials required." },
      { status: 401 }
    );
  }

  try {
    const { id } = await params;
    const safeId = sanitizePostgrestValue(id);

    DataStore.deleteVehicle(id);

    const client = supabaseAdmin;
    if (client && safeId && isValidUuid(safeId)) {
      try {
        await withDbTimeout(client.from("vehicle_images").delete().eq("vehicle_id", safeId), 5000);
        await withDbTimeout(client.from("vehicles").delete().eq("id", safeId), 5000);
      } catch {
        // Safe ignore
      }
    }

    try {
      revalidatePath("/");
      revalidatePath("/inventory");
      revalidatePath("/sitemap.xml");
    } catch {
      // Non-blocking
    }

    return NextResponse.json({ success: true, message: "Vehicle deleted successfully" });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to delete vehicle" },
      { status: 500 }
    );
  }
}
