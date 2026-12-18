import { NextRequest, NextResponse } from "next/server";
import { DataStore } from "@/lib/data/store";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabase } from "@/lib/supabase/client";
import { requireAdminAuth } from "@/lib/adminAuth";
import { isValidUuid, sanitizePostgrestValue } from "@/lib/utils";

function withTimeout<T>(promise: PromiseLike<T>, ms = 1500): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("Supabase timeout")), ms)),
  ]);
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const safeId = sanitizePostgrestValue(id);

    const localMatch = DataStore.getVehicleById(id) || DataStore.getVehicleBySlug(id);

    // First try live Supabase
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

        const { data, error } = await withTimeout(query, 1500);

        if (!error && data) {
          const localTime = localMatch?.updated_at ? new Date(localMatch.updated_at).getTime() : 0;
          const remoteTime = data.updated_at ? new Date(data.updated_at).getTime() : 0;
          if (localMatch && (!data.updated_at || localTime >= remoteTime)) {
            return NextResponse.json({ success: true, data: localMatch });
          }
          return NextResponse.json({ success: true, data });
        }
      } catch {
        // Safe fallback
      }
    }

    // Fallback to DataStore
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
    return NextResponse.json({ success: false, error: "Unauthorized. Admin credentials required." }, { status: 401 });
  }

  try {
    const { id } = await params;
    const safeId = sanitizePostgrestValue(id);
    const body = await request.json();

    // 1. Update in DataStore cache
    const updatedInStore = DataStore.updateVehicle(id, body);

    // 2. If Supabase is available, sync update to database
    const client = supabaseAdmin;
    if (client) {
      try {
        const dbUpdates: Record<string, any> = {
          updated_at: new Date().toISOString(),
        };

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
        if (body.make_id !== undefined && isValidUuid(body.make_id)) dbUpdates.make_id = body.make_id;
        if (body.model_id !== undefined && isValidUuid(body.model_id)) dbUpdates.model_id = body.model_id;

        const targetSlug = sanitizePostgrestValue(updatedInStore?.slug || safeId);
        const matchExpr = isValidUuid(safeId)
          ? `id.eq.${safeId},slug.eq.${targetSlug}`
          : `slug.eq.${targetSlug}`;

        const updatePromise = client
          .from("vehicles")
          .update(dbUpdates)
          .or(matchExpr)
          .select("id")
          .maybeSingle();

        const { data: updatedDbRow, error: dbError } = await withTimeout(updatePromise, 1500);

        if (dbError) {
          console.warn("Supabase update error (cached in store):", dbError.message);
        }

        const dbVehicleId = updatedDbRow?.id || (isValidUuid(safeId) ? safeId : null);

        // If images or imageUrl provided, sync primary image for UUID vehicles
        if (body.imageUrl && dbVehicleId) {
          const { data: existingImg } = await withTimeout(
            client
              .from("vehicle_images")
              .select("id")
              .eq("vehicle_id", dbVehicleId)
              .eq("is_primary", true)
              .maybeSingle(),
            1500
          );

          if (existingImg) {
            await withTimeout(
              client
                .from("vehicle_images")
                .update({ image_url: body.imageUrl })
                .eq("id", existingImg.id),
              1500
            );
          } else {
            await withTimeout(
              client.from("vehicle_images").insert({
                vehicle_id: dbVehicleId,
                image_url: body.imageUrl,
                storage_path: "cars/photo.webp",
                alt_text: body.variant || "Vehicle Photo",
                is_primary: true,
                sort_order: 0,
              }),
              1500
            );
          }
        }
      } catch (dbErr) {
        // Supabase offline, successfully stored in DataStore
      }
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
    return NextResponse.json({ success: false, error: "Unauthorized. Admin credentials required." }, { status: 401 });
  }

  try {
    const { id } = await params;
    const safeId = sanitizePostgrestValue(id);

    // 1. Delete in DataStore
    DataStore.deleteVehicle(id);

    // 2. Delete in Supabase if available
    const client = supabaseAdmin;
    if (client && safeId && isValidUuid(safeId)) {
      try {
        await withTimeout(client.from("vehicle_images").delete().eq("vehicle_id", safeId), 1500);
        await withTimeout(client.from("vehicles").delete().eq("id", safeId), 1500);
      } catch (dbErr) {
        // Safe ignore
      }
    }

    return NextResponse.json({ success: true, message: "Vehicle deleted successfully" });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to delete vehicle" },
      { status: 500 }
    );
  }
}
