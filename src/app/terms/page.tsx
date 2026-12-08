import React from "react";
import Link from "next/link";
import { ShieldCheck, FileText, Scale, RefreshCw, ArrowLeft } from "lucide-react";

export const metadata = {
  title: "Terms & Conditions | New Sai Car Bazar",
  description:
    "Terms of service, vehicle exchange policy, RC transfer guidelines, and privacy policy for New Sai Car Bazar, Barabanki.",
};

export default function TermsPage() {
  return (
    <div className="bg-[#0A0F1D] text-white min-h-screen py-14 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-10">
        <div className="space-y-3 border-b border-[#1C293A] pb-8">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </Link>
          <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
            Terms, Policies &amp; Privacy Notice
          </h1>
          <p className="text-sm text-slate-400">
            New Sai Car Bazar • Near Railway Crossing, Lucknow-Ayodhya Road, Barabanki, Uttar Pradesh 225001
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6">
          <section className="bg-[#121B2A] border border-[#273549] rounded-2xl p-6 sm:p-8 space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-white">
              <ShieldCheck className="w-5 h-5 text-[#ED0000]" />
              <h2>1. Vehicle Inspection &amp; Pricing Transparency</h2>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Every listed automobile undergoes multi-point mechanical, electrical, and chassis verification prior to sale. Listed prices represent showroom asking prices excluding applicable RTO transfer fees, road tax adjustments, or comprehensive insurance upgrades unless explicitly agreed in writing on the sale deed (विक्रय विलेख).
            </p>
          </section>

          <section className="bg-[#121B2A] border border-[#273549] rounded-2xl p-6 sm:p-8 space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-white">
              <RefreshCw className="w-5 h-5 text-emerald-400" />
              <h2>2. Vehicle Exchange Policy</h2>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              New Sai Car Bazar offers an Easy Vehicle Exchange option subject to physical inspection, clean ownership documentation, and mutually agreed valuation at the showroom. Any exchange adjustment is documented transparently in the transaction deed.
            </p>
          </section>

          <section className="bg-[#121B2A] border border-[#273549] rounded-2xl p-6 sm:p-8 space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-white">
              <FileText className="w-5 h-5 text-amber-400" />
              <h2>3. RC Ownership Transfer &amp; Documentation</h2>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Buyers and sellers must furnish valid government KYC (Aadhaar/PAN/DL) along with signed Form 29 and Form 30 transfer forms. RTO timelines depend on the respective regional transport authority; buyers can track live filing progress on our{" "}
              <Link href="/track-rc" className="text-[#ED0000] hover:underline font-semibold">
                RC Status Tracker
              </Link>
              .
            </p>
          </section>

          <section className="bg-[#121B2A] border border-[#273549] rounded-2xl p-6 sm:p-8 space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-white">
              <Scale className="w-5 h-5 text-blue-400" />
              <h2>4. Finance Estimates &amp; Privacy Protection</h2>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Monthly EMI numbers displayed on the website are indicative estimates (typically 9.5% p.a. baseline) and final sanction terms are determined by partner banks based on credit profile and vehicle valuation. Customer contact details submitted through enquiry, finance, or valuation forms are used solely to respond to your dealership request and are never sold to third parties.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
