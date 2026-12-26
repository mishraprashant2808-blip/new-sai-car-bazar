import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabase } from "@/lib/supabase/client";
import { DataStore } from "@/lib/data/store";
import { isValidUuid, sanitizePostgrestValue } from "@/lib/utils";

export const dynamic = "force-dynamic";

function withTimeout<T>(promise: PromiseLike<T>, ms = 5000): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("Supabase timeout")), ms)),
  ]);
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const safeSlug = sanitizePostgrestValue(slug);

  const localMatch = DataStore.getVehicleById(slug) || DataStore.getVehicleBySlug(slug);

  const client = supabaseAdmin || supabase;
  if (client && safeSlug) {
    try {
      // Only query id.eq when safeSlug is a valid UUID; otherwise PostgreSQL throws 22P02
      const filterExpr = isValidUuid(safeSlug)
        ? `slug.eq.${safeSlug},id.eq.${safeSlug}`
        : `slug.eq.${safeSlug}`;

      const query = client
        .from("vehicles")
        .select(`
          *,
          make:makes(*),
          model:models(*),
          images:vehicle_images(*)
        `)
        .or(filterExpr)
        .in("status", ["AVAILABLE", "RESERVED", "SOLD"])
        .maybeSingle();

      const { data, error } = await withTimeout(query, 5000);
      if (!error && data) {
        if (Array.isArray(data.images)) {
          data.images.sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
        }
        if (localMatch) {
          const localTime = localMatch.updated_at ? new Date(localMatch.updated_at).getTime() : 0;
          const remoteTime = data.updated_at ? new Date(data.updated_at).getTime() : 0;
          if (localTime > remoteTime) {
            return NextResponse.json({ success: true, data: localMatch });
          }
        }
        return NextResponse.json({ success: true, data });
      }
    } catch {
      // Fallback to DataStore
    }
  }

  if (!localMatch || localMatch.status === "DRAFT" || localMatch.status === "ARCHIVED") {
    return NextResponse.json({ success: false, error: "Vehicle not found" }, { status: 404 });
  }

  return NextResponse.json({ success: true, data: localMatch });
}
