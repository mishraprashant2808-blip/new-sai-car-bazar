import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ServerStore } from "@/lib/data/serverStore";
import { requireAdminAuth } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

function withTimeout<T>(promise: PromiseLike<T>, ms = 1500): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("Supabase timeout")), ms)),
  ]);
}

export async function GET(req: NextRequest) {
  if (!(await requireAdminAuth(req))) {
    return NextResponse.json({ error: "Unauthorized. Admin credentials required." }, { status: 401 });
  }

  try {
    if (supabaseAdmin) {
      try {
        const [leadsRes, financeRes, sellRes] = await withTimeout(
          Promise.all([
            supabaseAdmin.from("leads").select("*, vehicle:vehicles(slug, variant)").order("created_at", { ascending: false }),
            supabaseAdmin.from("finance_leads").select("*, vehicle:vehicles(slug, variant)").order("created_at", { ascending: false }),
            supabaseAdmin.from("sell_car_requests").select("*").order("created_at", { ascending: false }),
          ]),
          1500
        );

        const leads = leadsRes.data || ServerStore.getLeads();
        const financeLeads = financeRes.data || ServerStore.getFinanceLeads();
        const sellRequests = sellRes.data || ServerStore.getSellCarRequests();

        return NextResponse.json({
          success: true,
          data: {
            leads,
            financeLeads,
            sellRequests,
          },
        });
      } catch {
        // Fallback to DataStore when Supabase cloud is unreachable
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        leads: ServerStore.getLeads(),
        financeLeads: ServerStore.getFinanceLeads(),
        sellRequests: ServerStore.getSellCarRequests(),
      },
    });
  } catch (error: any) {
    console.error("Admin leads fetch error:", error);
    return NextResponse.json(
      {
        success: true,
        data: {
          leads: ServerStore.getLeads(),
          financeLeads: ServerStore.getFinanceLeads(),
          sellRequests: ServerStore.getSellCarRequests(),
        },
      },
      { status: 200 }
    );
  }
}

export async function PATCH(req: Request) {
  if (!(await requireAdminAuth(req))) {
    return NextResponse.json({ error: "Unauthorized. Admin credentials required." }, { status: 401 });
  }

  try {
    const { type, id, status } = await req.json();

    if (!id || !status) {
      return NextResponse.json({ success: false, error: "Missing id or status" }, { status: 400 });
    }

    if (supabaseAdmin) {
      let table = "leads";
      if (type === "finance") table = "finance_leads";
      if (type === "sellCar") table = "sell_car_requests";

      try {
        await withTimeout(
          supabaseAdmin
            .from(table)
            .update({ status, updated_at: new Date().toISOString() })
            .eq("id", id),
          1500
        );
      } catch {
        // Safe ignore
      }
    }

    // Also update ServerStore
    if (type === "enquiries") ServerStore.updateLeadStatus(id, status);
    else if (type === "finance") ServerStore.updateFinanceLeadStatus(id, status);
    else if (type === "sellCar") ServerStore.updateSellCarStatus(id, status);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
