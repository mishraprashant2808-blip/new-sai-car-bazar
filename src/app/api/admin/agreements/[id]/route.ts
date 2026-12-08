import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabase } from "@/lib/supabase/client";
import { ServerStore } from "@/lib/data/serverStore";
import { requireAdminAuth } from "@/lib/adminAuth";
import { isValidUuid } from "@/lib/utils";

const ALLOWED_UPDATE_FIELDS = [
  "deed_type", "deed_date", "party_name", "party_relation_type", "party_relation_name",
  "party_address", "party_mobile", "party_id_type", "party_id_number", "make_model",
  "variant", "color", "mfg_year", "reg_year", "reg_number", "fuel_type",
  "chassis_number", "engine_number", "odometer_reading", "reg_rto", "insurance_policy_no",
  "insurance_validity", "puc_number", "puc_validity", "total_price", "total_price_words",
  "advance_amount", "advance_receipt_no", "balance_amount", "payment_mode_1",
  "payment_ref_1", "payment_date_1", "payment_place_1", "rc_transfer_status",
  "form29_received", "form30_received", "rc_transfer_date", "rto_receipt_no",
  "notes", "witness1_name", "witness1_address", "witness1_mobile",
  "witness2_name", "witness2_address", "witness2_mobile",
] as const;

function pickUpdateFields(body: Record<string, any>) {
  const clean: Record<string, any> = {};
  for (const key of ALLOWED_UPDATE_FIELDS) {
    if (body[key] !== undefined) {
      clean[key] = body[key];
    }
  }
  return clean;
}

function getClient() {
  return supabaseAdmin || supabase;
}

function withTimeout<T>(promise: PromiseLike<T>, ms = 1200): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("Supabase timeout")), ms)),
  ]);
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdminAuth(req))) {
    return NextResponse.json({ error: "Unauthorized. Admin credentials required." }, { status: 401 });
  }

  const { id } = await params;
  const client = getClient();
  if (client) {
    try {
      const res = await withTimeout(
        client
          .from("agreements")
          .select("*")
          .eq("id", id)
          .single()
      );
      if (!res.error && res.data) {
        return NextResponse.json({ data: res.data });
      }
    } catch {
      // Fallback
    }
  }

  const item = ServerStore.getAgreementById(id);
  if (!item) return NextResponse.json({ error: "Deed not found" }, { status: 404 });
  return NextResponse.json({ data: item });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdminAuth(req))) {
    return NextResponse.json({ error: "Unauthorized. Admin credentials required." }, { status: 401 });
  }

  const { id } = await params;
  const rawBody = await req.json();
  const body = pickUpdateFields(rawBody);

  const client = getClient();
  if (client && isValidUuid(id)) {
    try {
      const res = await withTimeout(
        client
          .from("agreements")
          .update(body)
          .eq("id", id)
          .select()
          .single()
      );
      if (!res.error && res.data) {
        ServerStore.updateAgreement(id, body);
        return NextResponse.json({ data: res.data });
      }
    } catch {
      // Fallback
    }
  }

  const updated = ServerStore.updateAgreement(id, body);
  if (!updated) return NextResponse.json({ error: "Deed not found" }, { status: 404 });
  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdminAuth(req))) {
    return NextResponse.json({ error: "Unauthorized. Admin credentials required." }, { status: 401 });
  }

  const { id } = await params;

  const client = getClient();
  if (client && isValidUuid(id)) {
    try {
      const res = await withTimeout(
        client.from("agreements").delete().eq("id", id)
      );
      if (!res.error) {
        ServerStore.deleteAgreement(id);
        return NextResponse.json({ success: true });
      }
    } catch {
      // Fallback
    }
  }

  const success = ServerStore.deleteAgreement(id);
  return NextResponse.json({ success });
}
