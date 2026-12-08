import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabase } from "@/lib/supabase/client";
import { ServerStore } from "@/lib/data/serverStore";
import { numberToHindiWords } from "@/lib/hindiNumbers";
import { requireAdminAuth } from "@/lib/adminAuth";
import { sanitizePostgrestValue, isValidUuid } from "@/lib/utils";

const ALLOWED_AGREEMENT_FIELDS = [
  "deed_type", "deed_date", "party_name", "party_relation_type", "party_relation_name",
  "party_address", "party_mobile", "party_id_type", "party_id_number", "vehicle_id",
  "make_model", "variant", "color", "mfg_year", "reg_year", "reg_number", "fuel_type",
  "chassis_number", "engine_number", "odometer_reading", "reg_rto", "insurance_policy_no",
  "insurance_validity", "puc_number", "puc_validity", "total_price", "total_price_words",
  "advance_amount", "advance_receipt_no", "balance_amount", "payment_mode_1",
  "payment_ref_1", "payment_date_1", "payment_place_1", "rc_transfer_status",
  "form29_received", "form30_received", "rc_transfer_date", "rto_receipt_no",
  "notes", "witness1_name", "witness1_address", "witness1_mobile",
  "witness2_name", "witness2_address", "witness2_mobile",
] as const;

function pickAgreementFields(body: Record<string, any>) {
  const clean: Record<string, any> = {};
  for (const key of ALLOWED_AGREEMENT_FIELDS) {
    if (body[key] !== undefined) {
      clean[key] = body[key];
    }
  }
  if (clean.vehicle_id && !isValidUuid(clean.vehicle_id)) {
    clean.vehicle_id = null;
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

// GET /api/admin/agreements - list all agreements
export async function GET(req: NextRequest) {
  if (!(await requireAdminAuth(req))) {
    return NextResponse.json({ error: "Unauthorized. Admin credentials required." }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") || undefined;
  const search = searchParams.get("search") || undefined;
  const rc_status = searchParams.get("rc_status") || undefined;

  const client = getClient();
  if (client) {
    try {
      let query = client
        .from("agreements")
        .select("*")
        .order("created_at", { ascending: false });

      if (type) query = query.eq("deed_type", type);
      if (rc_status) query = query.eq("rc_transfer_status", rc_status);
      if (search) {
        const cleanSearch = sanitizePostgrestValue(search);
        if (cleanSearch) {
          query = query.or(
            `party_name.ilike.%${cleanSearch}%,party_mobile.ilike.%${cleanSearch}%,reg_number.ilike.%${cleanSearch}%,make_model.ilike.%${cleanSearch}%`
          );
        }
      }

      const res = await withTimeout(query);
      if (!res.error && res.data && res.data.length > 0) {
        return NextResponse.json({ data: res.data });
      }
    } catch {
      // Supabase timeout or missing table: fallback to DataStore
    }
  }

  // Graceful fallback to ServerStore
  const data = ServerStore.getAgreements({ type, search, rc_status });
  return NextResponse.json({ data });
}

// POST /api/admin/agreements - create new agreement
export async function POST(req: NextRequest) {
  if (!(await requireAdminAuth(req))) {
    return NextResponse.json({ error: "Unauthorized. Admin credentials required." }, { status: 401 });
  }

  try {
    const rawBody = await req.json();
    const body = pickAgreementFields(rawBody);

    if (!body.party_name || !body.reg_number || !body.make_model || !body.total_price) {
      return NextResponse.json({ error: "Missing required deed fields." }, { status: 400 });
    }

    if (!body.total_price_words && body.total_price) {
      body.total_price_words = numberToHindiWords(Number(body.total_price));
    }

    const client = getClient();
    if (client) {
      try {
        const prefix = body.deed_type === "PURCHASE" ? "NSCB-KRAY" : "NSCB-VIKRAY";
        const year = new Date().getFullYear();
        const countRes = await withTimeout(
          client
            .from("agreements")
            .select("*", { count: "exact", head: true })
            .eq("deed_type", body.deed_type)
        );
        const count = countRes?.count ?? 0;
        const num = String(count + 1).padStart(3, "0");
        const deed_number = `${prefix}-${year}-${num}`;

        const insertRes = await withTimeout(
          client
            .from("agreements")
            .insert({ ...body, deed_number })
            .select()
            .single()
        );

        if (!insertRes.error && insertRes.data) {
          ServerStore.createAgreement({ ...insertRes.data });
          return NextResponse.json({ data: insertRes.data }, { status: 201 });
        }
      } catch {
        // Supabase error or table missing: fallback to ServerStore below
      }
    }

    // Graceful fallback to ServerStore
    const newAgreement = ServerStore.createAgreement(body);
    return NextResponse.json({ data: newAgreement }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
