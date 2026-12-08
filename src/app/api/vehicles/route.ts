import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabase } from "@/lib/supabase/client";
import { DataStore } from "@/lib/data/store";

export const dynamic = "force-dynamic";

function withTimeout<T>(promise: PromiseLike<T>, ms = 1500): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("Supabase timeout")), ms)),
  ]);
}

export async function GET() {
  const client = supabaseAdmin || supabase;
  if (client) {
    try {
      const query = client
        .from("vehicles")
        .select(`
          *,
          make:makes(*),
          model:models(*),
          images:vehicle_images(*)
        `)
        .in("status", ["AVAILABLE", "RESERVED", "SOLD"])
        .order("created_at", { ascending: false });

      const res = await withTimeout(query, 1500);
      if (!res.error && Array.isArray(res.data) && res.data.length > 0) {
        const localVehicles = DataStore.getVehicles();
        const remoteMap = new Map(res.data.map((v: any) => [v.id, v]));
        const merged = localVehicles.map((localV) => {
          const remoteV = remoteMap.get(localV.id);
          if (!remoteV) return localV;
          const localTime = localV.updated_at ? new Date(localV.updated_at).getTime() : 0;
          const remoteTime = remoteV.updated_at ? new Date(remoteV.updated_at).getTime() : 0;
          return localTime >= remoteTime ? localV : remoteV;
        });
        const localIds = new Set(localVehicles.map((v) => v.id));
        const remoteOnly = res.data.filter((r: any) => !localIds.has(r.id));
        return NextResponse.json({ success: true, data: [...remoteOnly, ...merged] });
      }
    } catch {
      // Fallback to DataStore
    }
  }

  return NextResponse.json({
    success: true,
    data: DataStore.getVehicles(),
  });
}
