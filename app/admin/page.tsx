"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { format } from "date-fns";
import { serviceName } from "@/lib/service-name";
import { Clock, Wallet, RefreshCw, MessageCircle, CalendarDays, Globe, ArrowLeftRight, LayoutDashboard } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { toWaNumber } from "@/lib/countries";
import { bookingWhatsappMessage } from "@/lib/whatsapp";
import { formatMoney } from "@/lib/currency";
import { todayIn, fmt12 as tzFmt12, tzToTz, getTzAbbr, normalizeTz } from "@/lib/timezone";
import { useBusiness } from "@/lib/business";
import { useRefreshOnFocus } from "@/lib/use-refresh";
import { adToBs } from "@/lib/nepali-date";

interface Booking {
  id: string;
  date: string;
  start_time: string;
  duration_minutes: number;
  status: string;
  payment_status: string;
  payment_method: string | null;
  amount: number;
  currency: string | null;
  service_type: string;
  clients: { name: string; phone: string; birth_date: string | null; birth_time: string | null; birth_place: string | null; current_location: string | null; timezone: string | null; gender: string | null } | null;
  // The booking's calendar date/time as seen in the viewer's chosen primary
  // timezone — attached at fetch time so grouping and display never need to
  // reconvert (and always agree with each other).
  localDate?: string;
}

const NEPAL_TZ = "Asia/Kathmandu";

function addDays(dateStr: string, n: number): string {
  const d = new Date(dateStr + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

const STATUS_COLOR: Record<string, string> = {
  pending:   "bg-amber-500/20 text-amber-600",
  confirmed: "bg-green-500/20 text-green-700",
  completed: "bg-slate-500/20 text-slate-600",
  cancelled: "bg-red-500/20 text-red-600",
};

export default function AdminDashboard() {
  const { biz, settings, services } = useBusiness();
  const bizAbbr = getTzAbbr(biz.timezone);
  const bizIsNepal = biz.timezone === NEPAL_TZ;
  const primaryTzKey = `moonlight-admin-primary-tz:${biz.id}`;

  // Which zone the VIEWER sees first. This admin is used from both Nepal and
  // Canada, ~9h45m apart — "today" itself differs between them near either
  // midnight, so this drives date grouping, not just which label comes first.
  // Defaults to the business timezone (matches pre-existing behavior) until
  // the detection effect below runs client-side.
  const [primaryTz, setPrimaryTz] = useState(biz.timezone);

  useEffect(() => {
    if (bizIsNepal) return; // nothing to disambiguate — only one zone in play
    let resolved: string | null = null;
    try {
      const stored = localStorage.getItem(primaryTzKey);
      if (stored === NEPAL_TZ || stored === biz.timezone) resolved = stored;
    } catch { /* localStorage unavailable — fall through to detection */ }
    if (!resolved) {
      try {
        const detected = normalizeTz(Intl.DateTimeFormat().resolvedOptions().timeZone);
        resolved = detected === NEPAL_TZ ? NEPAL_TZ : biz.timezone;
      } catch { resolved = biz.timezone; }
    }
    setPrimaryTz(resolved);
  }, [biz.timezone, bizIsNepal]); // eslint-disable-line react-hooks/exhaustive-deps

  const secondaryTz = primaryTz === NEPAL_TZ ? biz.timezone : NEPAL_TZ;
  const primaryAbbr = getTzAbbr(primaryTz);
  const secondaryAbbr = getTzAbbr(secondaryTz);

  const togglePrimaryTz = () => {
    const next = primaryTz === NEPAL_TZ ? biz.timezone : NEPAL_TZ;
    setPrimaryTz(next);
    try { localStorage.setItem(primaryTzKey, next); } catch { /* best effort */ }
  };

  const [weekBookings, setWeekBookings] = useState<Booking[]>([]);
  const [detail, setDetail] = useState<Booking | null>(null);
  const [stats, setStats] = useState({ today: 0, pending: 0, unpaid: 0 });
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    // "Today" and the week window are anchored to the VIEWER's primary zone.
    const viewerToday = todayIn(primaryTz);
    const viewerWeekEnd = addDays(viewerToday, 6);

    // Bookings are stored on the BUSINESS calendar date, which can differ
    // from the viewer's date near midnight in either zone. Query a
    // business-date range padded a day on each side, then re-derive each
    // booking's exact viewer-local date and filter/bucket by that.
    const bizRangeStart = addDays(tzToTz(viewerToday, "00:00", primaryTz, biz.timezone).date, -1);
    const bizRangeEnd = addDays(tzToTz(viewerWeekEnd, "23:59", primaryTz, biz.timezone).date, 1);

    const [{ data: week }, { data: pending }, { data: unpaid }] = await Promise.all([
      supabase
        .from("bookings")
        .select("*, clients(name, phone, birth_date, birth_time, birth_place, current_location, timezone, gender)")
        .eq("business_id", biz.id)
        .gte("date", bizRangeStart)
        .lte("date", bizRangeEnd)
        .neq("status", "cancelled")
        .order("date")
        .order("start_time"),
      supabase.from("bookings").select("id").eq("business_id", biz.id).eq("status", "pending"),
      supabase.from("bookings").select("id").eq("business_id", biz.id).eq("payment_status", "unpaid").neq("status", "cancelled"),
    ]);

    const all = ((week as Booking[]) || [])
      .map(b => ({ ...b, localDate: tzToTz(b.date, b.start_time, biz.timezone, primaryTz).date }))
      .filter(b => b.localDate! >= viewerToday && b.localDate! <= viewerWeekEnd);

    setWeekBookings(all);
    setStats({
      today:   all.filter(b => b.localDate === viewerToday).length,
      pending: pending?.length || 0,
      unpaid:  unpaid?.length || 0,
    });
    setLoading(false);
  };

  useEffect(() => { load(); }, [primaryTz]); // eslint-disable-line react-hooks/exhaustive-deps
  // The PWA is resumed rather than reloaded, so without this the week grid can
  // still be showing a previous day's sessions under "Today".
  useRefreshOnFocus(load);

  const wa = (b: Booking) => {
    if (!b.clients?.phone) return;
    const msg = encodeURIComponent(bookingWhatsappMessage(b.clients.name, b.date, b.start_time, {
      whatsappNumber: settings.whatsapp_number,
      template: settings.wa_template,
      storageTz: biz.timezone,
      businessName: biz.name,
      birthDate: b.clients.birth_date,
      birthDateBs: b.clients.birth_date ? adToBs(b.clients.birth_date) : null,
      birthTime: b.clients.birth_time,
      birthPlace: b.clients.birth_place,
      clientLocation: b.clients.current_location,
      clientTimezone: b.clients.timezone,
    }));
    window.open(`https://wa.me/${toWaNumber(b.clients.phone)}?text=${msg}`, "_blank");
  };

  const viewerToday = todayIn(primaryTz);

  // Build 7-day list with labels, in the VIEWER's calendar
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const dateStr = addDays(viewerToday, i);
    const jsDate = new Date(dateStr + "T12:00:00");
    const dayLabel =
      i === 0 ? "Today" :
      i === 1 ? "Tomorrow" :
      format(jsDate, "EEEE");
    const dateLabel = format(jsDate, "MMM d");
    return { dateStr, dayLabel, dateLabel, isToday: i === 0 };
  });

  // Group by the viewer-local date, earliest first within each day. Sort on the
  // stored date AND time: one viewer day can span two business dates, so clock
  // time alone would put a 6:45 AM session after a 7:45 PM one.
  const byDate: Record<string, Booking[]> = {};
  for (const b of weekBookings) {
    const key = b.localDate ?? b.date;
    if (!byDate[key]) byDate[key] = [];
    byDate[key].push(b);
  }
  for (const d in byDate) byDate[d].sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));

  const amtDisplay = (b: Booking) =>
    formatMoney(b.amount, b.currency || (b.payment_method === "paypal" ? "USD" : "NPR"));

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto">
      <PageHeader
        icon={LayoutDashboard}
        title="Dashboard"
        subtitle={format(new Date(), "EEE, MMM d")}
        actions={
          <>
            {!bizIsNepal && (
              <button
                onClick={togglePrimaryTz}
                title="Switch which timezone is shown first"
                className="flex items-center gap-1.5 text-xs font-semibold text-purple-700 bg-purple-500/10 border border-purple-500/30 px-3 py-2 rounded-lg hover:bg-purple-500/20 transition-all"
              >
                <Globe size={13} />
                {primaryTz === NEPAL_TZ ? "Nepal" : "Business"} time
                <ArrowLeftRight size={12} />
              </button>
            )}
            <button onClick={load} className="text-slate-600 hover:text-slate-900 transition-colors p-2 rounded-xl hover:bg-slate-100">
              <RefreshCw size={18} />
            </button>
          </>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4 mb-7">
        {[
          { label: "Today's Sessions", value: stats.today, color: "purple" },
          { label: "Pending Confirm",  value: stats.pending, color: "amber" },
          { label: "Awaiting Payment", value: stats.unpaid,  color: "red" },
        ].map(({ label, value, color }) => (
          <div key={label} className={`cosmic-card p-3 sm:p-4 border-l-2 ${
            color === "purple" ? "border-l-purple-500" :
            color === "amber"  ? "border-l-amber-500"  : "border-l-red-500"
          }`}>
            <p className="text-slate-500 text-xs mb-1">{label}</p>
            <p className={`text-3xl font-bold ${
              color === "purple" ? "text-purple-700" :
              color === "amber"  ? "text-amber-600"  : "text-red-600"
            }`}>{value}</p>
          </div>
        ))}
      </div>

      {/* Week schedule */}
      <div className="flex items-center gap-2 mb-5">
        <CalendarDays size={18} className="text-amber-600" />
        <h2 className="text-lg font-semibold text-slate-900">This Week</h2>
      </div>

      {loading && weekBookings.length === 0 ? (
        <div className="cosmic-card p-12 text-center text-slate-500">Loading...</div>
      ) : (
        <div className="space-y-3">
          {weekDays.map(({ dateStr, dayLabel, dateLabel, isToday }) => {
            const dayBookings = byDate[dateStr] || [];
            // Empty days are one quiet line, so the days with sessions stand out
            if (dayBookings.length === 0 && !isToday) return (
              <div key={dateStr} className="flex items-center justify-between px-4 py-1 text-xs text-slate-400">
                <span><span className="font-semibold text-slate-500">{dayLabel}</span> &nbsp;{dateLabel}</span>
                <span>free</span>
              </div>
            );
            return (
              <div key={dateStr} className={`cosmic-card overflow-hidden ${isToday ? "border border-purple-500/40" : ""}`}>
                {/* Day header */}
                <div className={`flex items-center justify-between px-4 py-3 ${
                  isToday ? "bg-purple-500/10" : "bg-slate-50"
                }`}>
                  <div className="flex items-center gap-3">
                    <span className={`font-bold text-sm ${isToday ? "text-purple-700" : "text-slate-700"}`}>
                      {dayLabel}
                    </span>
                    <span className="text-slate-500 text-xs">{dateLabel}</span>
                  </div>
                  {dayBookings.length > 0 ? (
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                      isToday ? "bg-purple-500/20 text-purple-700" : "bg-slate-200 text-slate-600"
                    }`}>
                      {dayBookings.length} session{dayBookings.length !== 1 ? "s" : ""}
                    </span>
                  ) : (
                    <span className="text-slate-500 text-xs">No sessions</span>
                  )}
                </div>

                {/* Bookings */}
                {dayBookings.length > 0 && (
                  <div className="divide-y divide-[#e4e7f2]">
                    {dayBookings.map((b) => {
                      return (
                        <div key={b.id} className="flex items-center gap-2 px-3 py-3 hover:bg-slate-50 transition-all cursor-pointer" onClick={() => setDetail(b)}>
                          {/* Time — primary zone first, matching whichever country opened this dashboard */}
                          <div className="min-w-[80px] shrink-0 leading-tight">
                            <p className="text-slate-900 font-bold text-xs">
                              {tzFmt12(tzToTz(b.date, b.start_time, biz.timezone, primaryTz).time)} <span className="text-slate-500 font-normal">{primaryAbbr}</span>
                            </p>
                            {!bizIsNepal && (
                              <p className="text-amber-600/80 text-[11px]">
                                {tzFmt12(tzToTz(b.date, b.start_time, biz.timezone, secondaryTz).time)} <span className="text-slate-500">{secondaryAbbr}</span>
                              </p>
                            )}
                            <p className="text-slate-500 text-[11px]">{b.duration_minutes} min</p>
                          </div>

                          {/* Client + service */}
                          <div className="flex-1 min-w-0">
                            <p className="text-slate-800 font-semibold text-sm leading-tight break-words">{b.clients?.name || "—"}</p>
                            <p className="text-slate-500 text-[11px] truncate">{serviceName(services, b.service_type)}</p>
                          </div>

                          {/* Amount + status badges (pushed right) */}
                          <div className="flex flex-col items-end gap-0.5 shrink-0 ml-auto">
                            <span className="text-amber-600 text-xs font-bold whitespace-nowrap">{amtDisplay(b)}</span>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${STATUS_COLOR[b.status] || STATUS_COLOR.pending}`}>
                              {b.status}
                            </span>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                              b.payment_status === "paid" ? "bg-green-500/20 text-green-700" : "bg-red-500/20 text-red-600"
                            }`}>
                              {b.payment_status}
                            </span>
                          </div>

                          {/* WhatsApp */}
                          {b.clients?.phone && (
                            <button
                              onClick={(e) => { e.stopPropagation(); wa(b); }}
                              className="shrink-0 p-2.5 -mr-1 rounded-lg text-green-600 hover:text-green-700 hover:bg-green-500/10 transition-all"
                              title="WhatsApp" aria-label={`WhatsApp ${b.clients.name}`}
                            >
                              <MessageCircle size={18} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Booking detail modal */}
      {detail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-5"
          style={{ background: "rgba(15,23,42,0.35)", backdropFilter: "blur(6px)" }}
          onClick={() => setDetail(null)}>
          <div className="cosmic-card p-5 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-slate-900 font-bold">{detail.clients?.name || "Booking"}</h3>
              <button onClick={() => setDetail(null)} className="text-slate-500 hover:text-slate-900 text-xl leading-none">×</button>
            </div>
            <div className="space-y-2 text-sm">
              {([
                ["Service", serviceName(services, detail.service_type)],
                ["Date", format(new Date((detail.localDate ?? detail.date) + "T12:00"), "MMM d, yyyy")],
                ["Time", bizIsNepal
                  ? `${tzFmt12(detail.start_time)} ${bizAbbr} · ${detail.duration_minutes} min`
                  : `${tzFmt12(tzToTz(detail.date, detail.start_time, biz.timezone, primaryTz).time)} ${primaryAbbr} · ${tzFmt12(tzToTz(detail.date, detail.start_time, biz.timezone, secondaryTz).time)} ${secondaryAbbr} · ${detail.duration_minutes} min`],
                ["Phone", detail.clients?.phone],
                ["Birth Date", detail.clients?.birth_date],
                ["Birth Date (BS)", detail.clients?.birth_date ? adToBs(detail.clients.birth_date) : null],
                ["Birth Time", detail.clients?.birth_time ? tzFmt12(detail.clients.birth_time) : null],
                ["Birth Place", detail.clients?.birth_place],
                ["Location", detail.clients?.current_location],
                ["Gender", detail.clients?.gender],
                ["Amount", amtDisplay(detail)],
                ["Status", `${detail.status} · ${detail.payment_status}`],
              ] as [string, string | null | undefined][]).filter(([, v]) => v).map(([label, v]) => (
                <div key={label} className="flex justify-between gap-3">
                  <span className="text-slate-500">{label}</span>
                  <span className="text-slate-800 text-right">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
