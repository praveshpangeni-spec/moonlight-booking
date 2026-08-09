"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, subWeeks, subMonths } from "date-fns";
import { SERVICE_LABELS } from "@/lib/database.types";
import { Wallet, TrendingUp, Clock, CheckCircle, Search } from "lucide-react";
import { useBusiness } from "@/lib/business";
import { formatMoney } from "@/lib/currency";

type Range = "this_week" | "last_week" | "this_month" | "last_month" | "all";

interface Payment {
  id: string;
  date: string;
  start_time: string;
  amount: number;
  currency: string | null;
  service_type: string;
  payment_status: string;
  payment_method: string | null;
  payment_reference: string | null;
  status: string;
  clients: { name: string; phone: string } | null;
}

const RANGE_LABELS: { key: Range; label: string }[] = [
  { key: "this_week", label: "This Week" },
  { key: "last_week", label: "Last Week" },
  { key: "this_month", label: "This Month" },
  { key: "last_month", label: "Last Month" },
  { key: "all", label: "All Time" },
];

function getDateRange(range: Range): { from: string; to: string } | null {
  const now = new Date();
  if (range === "this_week") return {
    from: format(startOfWeek(now, { weekStartsOn: 0 }), "yyyy-MM-dd"),
    to: format(endOfWeek(now, { weekStartsOn: 0 }), "yyyy-MM-dd"),
  };
  if (range === "last_week") {
    const lw = subWeeks(now, 1);
    return {
      from: format(startOfWeek(lw, { weekStartsOn: 0 }), "yyyy-MM-dd"),
      to: format(endOfWeek(lw, { weekStartsOn: 0 }), "yyyy-MM-dd"),
    };
  }
  if (range === "this_month") return {
    from: format(startOfMonth(now), "yyyy-MM-dd"),
    to: format(endOfMonth(now), "yyyy-MM-dd"),
  };
  if (range === "last_month") {
    const lm = subMonths(now, 1);
    return {
      from: format(startOfMonth(lm), "yyyy-MM-dd"),
      to: format(endOfMonth(lm), "yyyy-MM-dd"),
    };
  }
  return null; // all time
}

export default function PaymentsPage() {
  const { biz } = useBusiness();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [range, setRange] = useState<Range>("this_month");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    let q = supabase
      .from("bookings")
      .select("id, date, start_time, amount, currency, service_type, payment_status, payment_method, payment_reference, status, clients(name, phone)")
      .eq("business_id", biz.id)
      .neq("status", "cancelled")
      .order("date", { ascending: false })
      .order("start_time", { ascending: false });

    const dr = getDateRange(range);
    if (dr) q = q.gte("date", dr.from).lte("date", dr.to);

    const { data } = await q;
    setPayments((data as Payment[]) || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, [range]);

  const markPaid = async (id: string) => {
    await supabase.from("bookings").update({ payment_status: "paid" }).eq("id", id);
    load();
  };

  const fmt12 = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return `${h > 12 ? h - 12 : h === 0 ? 12 : h}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
  };

  const filtered = payments.filter(p =>
    !search ||
    p.clients?.name.toLowerCase().includes(search.toLowerCase()) ||
    p.clients?.phone.includes(search)
  );

  // Never mix currencies: separate NPR / USD / CAD totals
  const sumBy = (list: Payment[]) => list.reduce(
    (acc, p) => {
      const cur = p.currency === "USD" ? "USD" : p.currency === "CAD" ? "CAD" : "NPR";
      acc[cur] += Number(p.amount) || 0;
      return acc;
    },
    { NPR: 0, USD: 0, CAD: 0 } as Record<"NPR" | "USD" | "CAD", number>,
  );
  const paidList   = filtered.filter(p => p.payment_status === "paid");
  const unpaidList = filtered.filter(p => p.payment_status === "unpaid");
  const collected  = sumBy(paidList);
  const pending    = sumBy(unpaidList);
  const extraCurrencies = (["USD", "CAD"] as const).filter(c => collected[c] > 0 || pending[c] > 0);
  const paidCount = paidList.length;
  const unpaidCount = unpaidList.length;

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold text-slate-900 mb-6">Payments</h1>

      {/* Range tabs */}
      <div className="flex gap-2 mb-5 overflow-x-auto pb-1">
        {RANGE_LABELS.map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setRange(key)}
            className={`px-4 py-1.5 rounded-xl text-sm font-semibold whitespace-nowrap transition-all ${
              range === key ? "bg-purple-600 text-white" : "bg-[#ffffff] border border-[#e4e7f2] text-slate-600 hover:text-slate-800"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <div className="cosmic-card p-4 border-l-2 border-l-green-500">
          <p className="text-slate-500 text-xs mb-1">Collected</p>
          <p className="text-green-700 text-xl font-bold">NPR {collected.NPR.toLocaleString()}</p>
          {extraCurrencies.map(c => (
            <p key={c} className="text-green-700 text-xl font-bold">{formatMoney(collected[c], c)}</p>
          ))}
          <p className="text-slate-500 text-xs mt-0.5">{paidCount} session{paidCount !== 1 ? "s" : ""}</p>
        </div>
        <div className="cosmic-card p-4 border-l-2 border-l-red-500">
          <p className="text-slate-500 text-xs mb-1">Pending</p>
          <p className="text-red-600 text-xl font-bold">NPR {pending.NPR.toLocaleString()}</p>
          {extraCurrencies.map(c => (
            <p key={c} className="text-red-600 text-xl font-bold">{formatMoney(pending[c], c)}</p>
          ))}
          <p className="text-slate-500 text-xs mt-0.5">{unpaidCount} session{unpaidCount !== 1 ? "s" : ""}</p>
        </div>
        <div className="cosmic-card p-4 border-l-2 border-l-amber-500">
          <p className="text-slate-500 text-xs mb-1">Total Expected</p>
          <p className="text-amber-600 text-xl font-bold">NPR {(collected.NPR + pending.NPR).toLocaleString()}</p>
          {extraCurrencies.map(c => (
            <p key={c} className="text-amber-600 text-xl font-bold">{formatMoney(collected[c] + pending[c], c)}</p>
          ))}
          <p className="text-slate-500 text-xs mt-0.5">{filtered.length} total</p>
        </div>
        <div className="cosmic-card p-4 border-l-2 border-l-purple-500">
          <p className="text-slate-500 text-xs mb-1">Collection Rate</p>
          <p className="text-purple-700 text-2xl font-bold">
            {filtered.length > 0 ? Math.round((paidCount / filtered.length) * 100) : 0}%
          </p>
          <p className="text-slate-500 text-xs mt-0.5">paid on time</p>
        </div>
      </div>

      {/* Search */}
      <div className="flex items-center gap-2 bg-[#ffffff] border border-[#e4e7f2] rounded-xl px-4 py-2.5 mb-4">
        <Search size={16} className="text-slate-500" />
        <input
          className="bg-transparent flex-1 text-slate-800 text-sm outline-none placeholder:text-slate-500"
          placeholder="Search by name or phone..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {/* Payment list */}
      {loading ? (
        <div className="text-center text-slate-500 py-12">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="cosmic-card p-12 text-center text-slate-500">No payments found</div>
      ) : (
        <div className="space-y-2">
          {filtered.map(p => {
            const service = SERVICE_LABELS[p.service_type as keyof typeof SERVICE_LABELS];
            const isPaid = p.payment_status === "paid";
            return (
              <div key={p.id} className="cosmic-card p-4 flex items-center gap-4">
                {/* Status icon */}
                <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                  isPaid ? "bg-green-500/20" : "bg-red-500/20"
                }`}>
                  {isPaid
                    ? <CheckCircle size={17} className="text-green-700" />
                    : <Clock size={17} className="text-red-600" />
                  }
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <p className="text-slate-900 font-semibold truncate">{p.clients?.name || "—"}</p>
                  <p className="text-slate-500 text-xs">
                    {format(new Date(p.date), "MMM d, yyyy")} · {fmt12(p.start_time)} · {service?.ne || p.service_type}
                  </p>
                </div>

                {/* Amount + action */}
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <p className="text-amber-600 font-bold text-sm">{formatMoney(p.amount, p.currency)}</p>
                    <span className={`text-xs font-medium ${isPaid ? "text-green-700" : "text-red-600"}`}>
                      {isPaid ? "paid" : "unpaid"}
                    </span>
                  </div>
                  {!isPaid && (
                    <button
                      onClick={() => markPaid(p.id)}
                      className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 bg-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-lg hover:bg-amber-500/20 transition-all"
                    >
                      <Wallet size={13} /> Mark Paid
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
