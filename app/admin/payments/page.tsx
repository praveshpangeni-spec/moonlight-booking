"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { format } from "date-fns";
import { SERVICE_LABELS } from "@/lib/database.types";
import { Wallet, TrendingUp, Clock, CheckCircle, Search } from "lucide-react";
import { useBusiness } from "@/lib/business";
import { useRefreshOnFocus } from "@/lib/use-refresh";
import { todayIn } from "@/lib/timezone";
import { formatMoney } from "@/lib/currency";

type Range = "this_week" | "last_week" | "this_month" | "last_month" | "all" | "custom";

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
  { key: "custom", label: "Custom" },
];

// Range maths runs on the BUSINESS's calendar date, never the viewer's device
// date. `bookings.date` is stored in the business timezone, so computing
// boundaries from a device in another timezone (e.g. viewing a Toronto
// business from Nepal, +9h45m) pushed sessions into the wrong week/month and
// made the totals disagree with the dashboard. Everything below is UTC-based
// arithmetic on a plain yyyy-MM-dd string to keep it timezone-free.
const ymd = (d: Date) => d.toISOString().slice(0, 10);

function parseYmd(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

// For DISPLAY only: a local-midnight Date, so date-fns renders the same
// calendar day everywhere. `new Date("2026-08-11")` is UTC midnight and
// formats as "Aug 10" in any negative-offset timezone (e.g. Toronto).
function parseYmdLocal(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
const fmtDate = (s: string) => format(parseYmdLocal(s), "MMM d, yyyy");

function addUtcDays(d: Date, n: number): Date {
  const x = new Date(d.getTime());
  x.setUTCDate(x.getUTCDate() + n);
  return x;
}

function getDateRange(range: Range, today: string): { from: string; to: string } | null {
  const t = parseYmd(today);
  if (range === "this_week" || range === "last_week") {
    const base = range === "this_week" ? t : addUtcDays(t, -7);
    const start = addUtcDays(base, -base.getUTCDay()); // week starts Sunday
    return { from: ymd(start), to: ymd(addUtcDays(start, 6)) };
  }
  if (range === "this_month" || range === "last_month") {
    const y = t.getUTCFullYear();
    const m = t.getUTCMonth() + (range === "this_month" ? 0 : -1);
    return {
      from: ymd(new Date(Date.UTC(y, m, 1))),
      to: ymd(new Date(Date.UTC(y, m + 1, 0))), // day 0 of next month = last day of this one
    };
  }
  return null; // all time / custom (handled by the pickers)
}

export default function PaymentsPage() {
  const { biz } = useBusiness();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [range, setRange] = useState<Range>("this_month");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  // Custom range, defaulted to the business's current month
  const bizToday = todayIn(biz.timezone);
  const thisMonth = getDateRange("this_month", bizToday)!;
  const [customFrom, setCustomFrom] = useState(thisMonth.from);
  const [customTo, setCustomTo] = useState(thisMonth.to);

  const activeRange =
    range === "custom"
      ? { from: customFrom, to: customTo }
      : getDateRange(range, todayIn(biz.timezone));

  const load = async () => {
    setLoading(true);
    let q = supabase
      .from("bookings")
      .select("id, date, start_time, amount, currency, service_type, payment_status, payment_method, payment_reference, status, clients(name, phone)")
      .eq("business_id", biz.id)
      .neq("status", "cancelled")
      .order("date", { ascending: false })
      .order("start_time", { ascending: false });

    // Filtered on `date` = the scheduled consultation date
    if (activeRange) {
      if (activeRange.from) q = q.gte("date", activeRange.from);
      if (activeRange.to)   q = q.lte("date", activeRange.to);
    }

    const { data } = await q;
    setPayments((data as Payment[]) || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, [range, customFrom, customTo]);
  useRefreshOnFocus(load);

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
      <div className="flex items-baseline justify-between mb-6 gap-3 flex-wrap">
        <h1 className="text-2xl font-bold text-slate-900">Payments</h1>
        <p className="text-slate-500 text-xs">by consultation date</p>
      </div>

      {/* Range tabs */}
      <div className="flex gap-2 mb-3 overflow-x-auto pb-1">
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

      {/* Custom date range — filters on when the consultation is scheduled */}
      {range === "custom" && (
        <div className="cosmic-card p-4 mb-5 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[140px]">
            <label className="text-slate-500 text-xs mb-1 block">From</label>
            <input
              type="date"
              style={{ colorScheme: "light" }}
              className="bg-[#f1f3fa] border border-[#e4e7f2] rounded-xl px-3 py-2 text-slate-800 text-sm w-full outline-none focus:border-purple-500 transition-all"
              value={customFrom}
              onChange={e => setCustomFrom(e.target.value)}
            />
          </div>
          <div className="flex-1 min-w-[140px]">
            <label className="text-slate-500 text-xs mb-1 block">To</label>
            <input
              type="date"
              style={{ colorScheme: "light" }}
              className="bg-[#f1f3fa] border border-[#e4e7f2] rounded-xl px-3 py-2 text-slate-800 text-sm w-full outline-none focus:border-purple-500 transition-all"
              value={customTo}
              onChange={e => setCustomTo(e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Active window (so the figures are never ambiguous) */}
      {activeRange && (
        <p className="text-slate-500 text-xs mb-4">
          Showing consultations from{" "}
          <span className="text-slate-700 font-medium">{fmtDate(activeRange.from)}</span>
          {" "}to{" "}
          <span className="text-slate-700 font-medium">{fmtDate(activeRange.to)}</span>
        </p>
      )}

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
                    {fmtDate(p.date)} · {fmt12(p.start_time)} · {service?.ne || p.service_type}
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
