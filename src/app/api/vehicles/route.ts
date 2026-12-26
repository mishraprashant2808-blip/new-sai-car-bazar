import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabase } from "@/lib/supabase/client";
import { DataStore } from "@/lib/data/store";

export const dynamic = "force-dynamic";

function withTimeout<T>(promise: PromiseLike<T>, ms = 5000): Promise<T> {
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

      const res = await withTimeout(query, 5000);
      if (!res.error && Array.isArray(res.data) && res.data.length > 0) {
        const sortedRemote = res.data.map((v: any) => ({
          ...v,
          images: Array.isArray(v.images)
            ? [...v.images].sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
            : [],
        }));
        const remoteIds = new Set(sortedRemote.map((v: any) => v.id));
        const localOnly = DataStore.getVehicles().filter((v) => !remoteIds.has(v.id));
        return NextResponse.json({ success: true, data: [...sortedRemote, ...localOnly] });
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
