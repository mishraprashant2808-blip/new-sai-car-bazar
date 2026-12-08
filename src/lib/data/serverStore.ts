import { Agreement, FinanceLead, Lead, SellCarRequest } from "@/types";
import {
  SERVER_INITIAL_AGREEMENTS,
  SERVER_INITIAL_FINANCE_LEADS,
  SERVER_INITIAL_LEADS,
  SERVER_INITIAL_SELL_CAR_REQUESTS,
} from "./serverSeeds";

const globalServerStore = globalThis as unknown as {
  __agreementsCache?: Agreement[];
  __leadsCache?: Lead[];
  __financeLeadsCache?: FinanceLead[];
  __sellCarCache?: SellCarRequest[];
};

function getAgreementsCache(): Agreement[] {
  if (!globalServerStore.__agreementsCache) {
    globalServerStore.__agreementsCache = [...SERVER_INITIAL_AGREEMENTS];
  }
  return globalServerStore.__agreementsCache;
}

function getLeadsCache(): Lead[] {
  if (!globalServerStore.__leadsCache) {
    globalServerStore.__leadsCache = [...SERVER_INITIAL_LEADS];
  }
  return globalServerStore.__leadsCache;
}

function getFinanceLeadsCache(): FinanceLead[] {
  if (!globalServerStore.__financeLeadsCache) {
    globalServerStore.__financeLeadsCache = [...SERVER_INITIAL_FINANCE_LEADS];
  }
  return globalServerStore.__financeLeadsCache;
}

function getSellCarCache(): SellCarRequest[] {
  if (!globalServerStore.__sellCarCache) {
    globalServerStore.__sellCarCache = [...SERVER_INITIAL_SELL_CAR_REQUESTS];
  }
  return globalServerStore.__sellCarCache;
}

export const ServerStore = {
  getLeads(): Lead[] {
    return [...getLeadsCache()].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  },

  createLead(data: Omit<Lead, "id" | "status" | "created_at">): Lead {
    const newLead: Lead = {
      ...data,
      id: `lead-${Date.now()}`,
      status: "NEW",
      created_at: new Date().toISOString(),
    };
    getLeadsCache().unshift(newLead);
    return newLead;
  },

  updateLeadStatus(id: string, status: Lead["status"]): Lead | undefined {
    const lead = getLeadsCache().find((l) => l.id === id);
    if (lead) lead.status = status;
    return lead;
  },

  getFinanceLeads(): FinanceLead[] {
    return [...getFinanceLeadsCache()].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  },

  createFinanceLead(data: Omit<FinanceLead, "id" | "status" | "created_at">): FinanceLead {
    const newFinLead: FinanceLead = {
      ...data,
      id: `fin-${Date.now()}`,
      status: "NEW",
      created_at: new Date().toISOString(),
    };
    getFinanceLeadsCache().unshift(newFinLead);
    return newFinLead;
  },

  updateFinanceLeadStatus(id: string, status: FinanceLead["status"]): FinanceLead | undefined {
    const lead = getFinanceLeadsCache().find((l) => l.id === id);
    if (lead) lead.status = status;
    return lead;
  },

  getSellCarRequests(): SellCarRequest[] {
    return [...getSellCarCache()].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  },

  createSellCarRequest(data: Omit<SellCarRequest, "id" | "status" | "created_at">): SellCarRequest {
    const newReq: SellCarRequest = {
      ...data,
      id: `sell-${Date.now()}`,
      status: "NEW",
      created_at: new Date().toISOString(),
    };
    getSellCarCache().unshift(newReq);
    return newReq;
  },

  updateSellCarStatus(id: string, status: SellCarRequest["status"]): SellCarRequest | undefined {
    const req = getSellCarCache().find((r) => r.id === id);
    if (req) req.status = status;
    return req;
  },

  getAgreements(params?: { type?: string; rc_status?: string; search?: string }): Agreement[] {
    let result = [...getAgreementsCache()];
    if (params?.type) {
      result = result.filter((a) => a.deed_type === params.type);
    }
    if (params?.rc_status) {
      result = result.filter((a) => a.rc_transfer_status === params.rc_status);
    }
    if (params?.search) {
      const q = params.search.toLowerCase().trim();
      result = result.filter(
        (a) =>
          a.party_name?.toLowerCase().includes(q) ||
          a.party_mobile?.includes(q) ||
          a.reg_number?.toLowerCase().includes(q) ||
          a.make_model?.toLowerCase().includes(q) ||
          a.deed_number?.toLowerCase().includes(q)
      );
    }
    return result;
  },

  getAgreementById(id: string): Agreement | undefined {
    return getAgreementsCache().find((a) => a.id === id);
  },

  createAgreement(data: Partial<Agreement>): Agreement {
    const list = getAgreementsCache();
    const prefix = data.deed_type === "PURCHASE" ? "NSCB-KRAY" : "NSCB-VIKRAY";
    const year = new Date().getFullYear();
    const count = list.filter((a) => a.deed_type === data.deed_type).length + 1;
    const num = String(count).padStart(3, "0");
    const deed_number = data.deed_number || `${prefix}-${year}-${num}`;

    const newAgreement: Agreement = {
      id: data.id || `agr-${Date.now()}`,
      deed_type: data.deed_type || "SALE",
      deed_number,
      deed_date: data.deed_date || new Date().toISOString().slice(0, 10),
      party_name: data.party_name || "",
      party_relation_type: data.party_relation_type || "पुत्र",
      party_relation_name: data.party_relation_name || "",
      party_address: data.party_address || "",
      party_mobile: data.party_mobile || "",
      party_id_type: data.party_id_type || "Aadhaar",
      party_id_number: data.party_id_number || "",
      vehicle_id: data.vehicle_id,
      make_model: data.make_model || "",
      variant: data.variant,
      color: data.color,
      mfg_year: data.mfg_year,
      reg_year: data.reg_year,
      reg_number: data.reg_number || "",
      fuel_type: data.fuel_type || "PETROL",
      chassis_number: data.chassis_number,
      engine_number: data.engine_number,
      odometer_reading: data.odometer_reading,
      reg_rto: data.reg_rto,
      insurance_policy_no: data.insurance_policy_no,
      insurance_validity: data.insurance_validity,
      puc_number: data.puc_number,
      puc_validity: data.puc_validity,
      total_price: data.total_price || 0,
      total_price_words: data.total_price_words || "",
      advance_amount: data.advance_amount || 0,
      advance_receipt_no: data.advance_receipt_no,
      balance_amount: data.balance_amount || 0,
      payment_mode_1: data.payment_mode_1,
      payment_ref_1: data.payment_ref_1,
      payment_date_1: data.payment_date_1,
      payment_place_1: data.payment_place_1,
      rc_transfer_status: data.rc_transfer_status || "PENDING",
      form29_received: data.form29_received || false,
      form30_received: data.form30_received || false,
      rc_transfer_date: data.rc_transfer_date,
      rto_receipt_no: data.rto_receipt_no,
      notes: data.notes,
      witness1_name: data.witness1_name,
      witness1_address: data.witness1_address,
      witness1_mobile: data.witness1_mobile,
      witness2_name: data.witness2_name,
      witness2_address: data.witness2_address,
      witness2_mobile: data.witness2_mobile,
      created_at: data.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    list.unshift(newAgreement);
    return newAgreement;
  },

  updateAgreement(id: string, updates: Partial<Agreement>): Agreement | undefined {
    const list = getAgreementsCache();
    const index = list.findIndex((a) => a.id === id);
    if (index === -1) return undefined;
    list[index] = {
      ...list[index],
      ...updates,
      updated_at: new Date().toISOString(),
    };
    return list[index];
  },

  deleteAgreement(id: string): boolean {
    const list = getAgreementsCache();
    const before = list.length;
    const filtered = list.filter((a) => a.id !== id);
    globalServerStore.__agreementsCache = filtered;
    return filtered.length < before;
  },
};
