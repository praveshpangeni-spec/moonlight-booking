"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { format } from "date-fns";
import { SERVICE_LABELS } from "@/lib/database.types";
import { Search, ChevronDown, ChevronUp, Phone, MapPin, Calendar, MessageCircle, Trash2, Loader2, Clock, User, CalendarPlus, X } from "lucide-react";
import { toWaNumber } from "@/lib/countries";
import { useBusiness, type Business, type Service } from "@/lib/business";
import { useRefreshOnFocus } from "@/lib/use-refresh";
import { formatMoney, CURRENCIES } from "@/lib/currency";
import { adToBs } from "@/lib/nepali-date";
import { getTzAbbr, todayIn } from "@/lib/timezone";
import { addToCalendar } from "@/lib/calendar";

interface Client {
  id: string;
  name: string;
  phone: string;
  birth_date: string | null;
  birth_time: string | null;
  birth_place: string | null;
  gender: string | null;
  current_location: string | null;
  created_at: string;
}

interface Booking {
  id: string;
  date: string;
  start_time: string;
  duration_minutes: number;
  status: string;
  payment_status: string;
  amount: number;
  currency: string | null;
  service_type: string;
}

interface ClientWithBookings extends Client {
  bookings?: Booking[];
}

export default function ClientsPage() {
  const { biz, services } = useBusiness();
  const [clients, setClients] = useState<ClientWithBookings[]>([]);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [bookingMap, setBookingMap] = useState<Record<string, Booking[]>>({});
  const [loading, setLoading] = useState(true);
  const [loadingBookings, setLoadingBookings] = useState<string | null>(null);
  const [deletingClient, setDeletingClient] = useState<string | null>(null);
  const [followUp, setFollowUp] = useState<Client | null>(null); // client to schedule a follow-up for

  const load = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("clients")
      .select("*")
      .eq("business_id", biz.id)
      .order("created_at", { ascending: false });
    setClients((data as ClientWithBookings[]) || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);
  useRefreshOnFocus(load);

  const loadBookings = async (clientId: string) => {
    if (bookingMap[clientId]) return; // already loaded
    setLoadingBookings(clientId);
    const { data } = await supabase
      .from("bookings")
      .select("id, date, start_time, duration_minutes, status, payment_status, amount, currency, service_type")
      .eq("client_id", clientId)
      .order("date", { ascending: false });
    setBookingMap(prev => ({ ...prev, [clientId]: (data as Booking[]) || [] }));
    setLoadingBookings(null);
  };

  const toggle = (id: string) => {
    if (expanded === id) {
      setExpanded(null);
    } else {
      setExpanded(id);
      loadBookings(id);
    }
  };

  const deleteClient = async (id: string, name: string) => {
    if (!window.confirm(`Delete ${name} and all their bookings? This cannot be undone.`)) return;
    setDeletingClient(id);
    // Delete bookings first to avoid FK constraint, then client
    await supabase.from("bookings").delete().eq("client_id", id);
    await supabase.from("clients").delete().eq("id", id);
    setClients(prev => prev.filter(c => c.id !== id));
    setBookingMap(prev => { const n = { ...prev }; delete n[id]; return n; });
    if (expanded === id) setExpanded(null);
    setDeletingClient(null);
  };

  const fmt12 = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return `${h > 12 ? h - 12 : h === 0 ? 12 : h}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
  };

  const filtered = clients.filter(c =>
    !search ||
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.phone.includes(search)
  );

  const STATUS_COLOR: Record<string, string> = {
    pending: "bg-amber-500/20 text-amber-600",
    confirmed: "bg-green-500/20 text-green-700",
    completed: "bg-slate-500/20 text-slate-600",
    cancelled: "bg-red-500/20 text-red-600",
  };

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Clients</h1>
        <span className="text-slate-500 text-sm">{clients.length} total</span>
      </div>

      {/* Search */}
      <div className="flex items-center gap-2 bg-[#ffffff] border border-[#e4e7f2] rounded-xl px-4 py-2.5 mb-5">
        <Search size={16} className="text-slate-500" />
        <input
          className="bg-transparent flex-1 text-slate-800 text-sm outline-none placeholder:text-slate-500"
          placeholder="Search by name or phone..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="text-center text-slate-500 py-12">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="cosmic-card p-12 text-center text-slate-500">No clients found</div>
      ) : (
        <div className="space-y-2">
          {filtered.map(c => {
            const isOpen = expanded === c.id;
            const sessionBookings = bookingMap[c.id] || [];
            // Never mix currencies: accumulate per-currency, then join for display
            const spentByCurrency: Record<string, number> = {};
            for (const b of sessionBookings) {
              if (b.status !== "cancelled" && b.payment_status === "paid") {
                const cur = (b.currency || "NPR").toUpperCase();
                spentByCurrency[cur] = (spentByCurrency[cur] || 0) + (Number(b.amount) || 0);
              }
            }
            const totalSpentDisplay = Object.entries(spentByCurrency)
              .map(([cur, amt]) => formatMoney(amt, cur))
              .join(" + ") || formatMoney(0, "NPR");
            const sessionCount = sessionBookings.filter(b => b.status !== "cancelled").length;

            return (
              <div key={c.id} className="cosmic-card overflow-hidden">
                <button
                  className="w-full p-4 text-left flex items-center gap-4 hover:bg-slate-50 transition-all"
                  onClick={() => toggle(c.id)}
                >
                  {/* Avatar */}
                  <div className="w-10 h-10 rounded-full bg-purple-600/30 border border-purple-500/40 flex items-center justify-center shrink-0">
                    <span className="text-purple-700 font-bold text-sm">
                      {c.name.charAt(0).toUpperCase()}
                    </span>
                  </div>

                  {/* Name + phone */}
                  <div className="flex-1 min-w-0">
                    <p className="text-slate-900 font-semibold truncate">{c.name}</p>
                    <p className="text-slate-500 text-xs">{c.phone}</p>
                  </div>

                  {/* Stats */}
                  <div className="text-right shrink-0">
                    <p className="text-amber-600 text-sm font-bold">
                      {isOpen && bookingMap[c.id] ? totalSpentDisplay : ""}
                    </p>
                    <p className="text-slate-500 text-xs">
                      {format(new Date(c.created_at), "MMM d, yyyy")}
                    </p>
                  </div>

                  {isOpen ? <ChevronUp size={16} className="text-slate-500 shrink-0" /> : <ChevronDown size={16} className="text-slate-500 shrink-0" />}
                </button>

                {isOpen && (
                  <div className="px-4 pb-4 border-t border-[#e4e7f2] pt-3 space-y-4">
                    {/* Client details — everything on file for this person */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="flex items-center gap-2 text-sm text-slate-600">
                        <Phone size={14} className="text-purple-700 shrink-0" />
                        <span>{c.phone}</span>
                      </div>
                      {c.birth_date && (
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                          <Calendar size={14} className="text-purple-700 shrink-0" />
                          <span>{c.birth_date} AD</span>
                        </div>
                      )}
                      {c.birth_date && adToBs(c.birth_date) && (
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                          <Calendar size={14} className="text-amber-600 shrink-0" />
                          <span>{adToBs(c.birth_date)}</span>
                        </div>
                      )}
                      {c.birth_time && (
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                          <Clock size={14} className="text-purple-700 shrink-0" />
                          <span>{fmt12(c.birth_time)}</span>
                        </div>
                      )}
                      {c.birth_place && (
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                          <MapPin size={14} className="text-purple-700 shrink-0" />
                          <span className="truncate">{c.birth_place}</span>
                        </div>
                      )}
                      {c.current_location && (
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                          <MapPin size={14} className="text-amber-600 shrink-0" />
                          <span className="truncate">{c.current_location}</span>
                        </div>
                      )}
                      {c.gender && (
                        <div className="flex items-center gap-2 text-sm text-slate-600">
                          <User size={14} className="text-purple-700 shrink-0" />
                          <span className="capitalize">{c.gender}</span>
                        </div>
                      )}
                    </div>

                    {/* Schedule follow-up + WhatsApp + stats + delete */}
                    <div className="flex items-center flex-wrap gap-3">
                      <button
                        onClick={() => setFollowUp(c)}
                        className="flex items-center gap-1.5 text-xs font-semibold text-purple-700 bg-purple-500/10 border border-purple-500/30 px-3 py-1.5 rounded-lg hover:bg-purple-500/20 transition-all"
                      >
                        <CalendarPlus size={13} /> Schedule Follow-up
                      </button>
                      <a
                        href={`https://wa.me/${toWaNumber(c.phone)}?text=${encodeURIComponent(`नमस्ते ${c.name}!`)}`}
                        target="_blank"
                        className="flex items-center gap-1.5 text-xs font-semibold text-[#22c55e] bg-green-500/10 border border-green-500/30 px-3 py-1.5 rounded-lg hover:bg-green-500/20 transition-all"
                      >
                        <MessageCircle size={13} /> WhatsApp
                      </a>
                      {bookingMap[c.id] && (
                        <span className="text-slate-500 text-xs flex-1">
                          {sessionCount} session{sessionCount !== 1 ? "s" : ""} · {totalSpentDisplay} paid
                        </span>
                      )}
                      <button
                        onClick={() => deleteClient(c.id, c.name)}
                        disabled={deletingClient === c.id}
                        className="flex items-center gap-1.5 text-xs font-semibold text-red-600 bg-red-500/10 border border-red-500/30 px-3 py-1.5 rounded-lg hover:bg-red-500/20 transition-all disabled:opacity-50"
                      >
                        {deletingClient === c.id
                          ? <Loader2 size={13} className="animate-spin" />
                          : <Trash2 size={13} />}
                        Delete
                      </button>
                    </div>

                    {/* Booking history */}
                    <div>
                      <p className="text-slate-500 text-xs font-bold uppercase tracking-wider mb-2">Session History</p>
                      {loadingBookings === c.id ? (
                        <p className="text-slate-500 text-sm">Loading...</p>
                      ) : sessionBookings.length === 0 ? (
                        <p className="text-slate-500 text-sm">No sessions yet</p>
                      ) : (
                        <div className="space-y-1.5">
                          {sessionBookings.map(b => {
                            const service = SERVICE_LABELS[b.service_type as keyof typeof SERVICE_LABELS];
                            return (
                              <div key={b.id} className="flex items-center gap-3 bg-[#f1f3fa] rounded-xl px-3 py-2">
                                <div className="flex-1 min-w-0">
                                  <p className="text-slate-700 text-sm">
                                    {format(new Date(b.date + "T12:00"), "MMM d, yyyy")} · {fmt12(b.start_time)}
                                  </p>
                                  <p className="text-slate-500 text-xs">{service?.ne || b.service_type} · {b.duration_minutes}m</p>
                                </div>
                                <span className="text-amber-600 text-xs font-bold shrink-0">
                                  {formatMoney(b.amount, b.currency)}
                                </span>
                                <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${STATUS_COLOR[b.status]}`}>
                                  {b.status}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {followUp && (
        <FollowUpModal
          client={followUp}
          biz={biz}
          services={services}
          onClose={() => setFollowUp(null)}
          onSaved={() => {
            // refresh that client's session history and close
            setBookingMap(prev => { const n = { ...prev }; delete n[followUp.id]; return n; });
            if (expanded === followUp.id) loadBookings(followUp.id);
            setFollowUp(null);
          }}
        />
      )}
    </div>
  );
}

// ── Follow-up booking modal ──────────────────────────────────────────
// Books another session for an EXISTING client (same client_id, keeps their
// history together). Times are entered in the business's own timezone.
function FollowUpModal({
  client, biz, services, onClose, onSaved,
}: {
  client: Client;
  biz: Business;
  services: Service[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const activeServices = services.filter(s => s.active);
  const bizAbbr = getTzAbbr(biz.timezone);
  const inputCls = "w-full bg-[#f1f3fa] border border-[#e4e7f2] rounded-xl px-3 py-2 text-slate-800 text-sm outline-none focus:border-purple-500 transition-all";

  const first = activeServices[0];
  const [form, setForm] = useState({
    service: first?.key || "birth_chart",
    date: todayIn(biz.timezone),
    startTime: "10:00",
    duration: first?.duration_minutes || 60,
    amount: first?.price || 0,
    currency: biz.currency || "NPR",
    status: "confirmed",
    paymentMethod: "esewa",
    paymentStatus: "unpaid",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const svc = (key: string) => activeServices.find(s => s.key === key);
  const onService = (key: string) => {
    const s = svc(key);
    setForm(f => ({ ...f, service: key, amount: s ? Number(s.price) : f.amount, duration: s ? s.duration_minutes : f.duration }));
  };

  const save = async () => {
    setError("");
    if (!form.date || !form.startTime) { setError("Date and time are required"); return; }
    setSaving(true);
    try {
      const { error: bErr } = await supabase.from("bookings").insert({
        business_id:      biz.id,
        client_id:        client.id,
        service_type:     form.service,
        date:             form.date,
        start_time:       form.startTime,
        duration_minutes: Number(form.duration) || 60,
        status:           form.status,
        amount:           Number(form.amount) || 0,
        currency:         form.currency,
        payment_status:   form.paymentStatus,
        payment_method:   form.paymentMethod,
        source:           "web" as const,
        admin_notes:      form.notes.trim() || null,
      } as never);
      if (bErr) { setError(bErr.message); setSaving(false); return; }

      addToCalendar({
        name: client.name,
        date: form.date,
        startTime: form.startTime,
        durationMinutes: Number(form.duration) || 60,
        service: svc(form.service)?.name_en,
        notes: form.notes.trim() || undefined,
        paymentStatus: form.paymentStatus,
        businessId: biz.id,
      });
      onSaved();
    } catch (e: any) { setError(e.message); }
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 py-8 overflow-y-auto"
      style={{ background: "rgba(15,23,42,0.35)", backdropFilter: "blur(6px)" }}
      onClick={onClose}>
      <div className="cosmic-card p-5 w-full max-w-md my-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-slate-900 font-bold">Schedule Follow-up</h3>
            <p className="text-slate-500 text-xs">{client.name}</p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-900"><X size={18} /></button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="text-slate-500 text-xs mb-1 block">Service</label>
            <select className={inputCls} style={{ colorScheme: "light" }}
              value={form.service} onChange={e => onService(e.target.value)}>
              {activeServices.map(s => <option key={s.key} value={s.key}>{s.name_en}</option>)}
            </select>
          </div>
          <div>
            <label className="text-slate-500 text-xs mb-1 block">Date</label>
            <input className={inputCls} type="date" style={{ colorScheme: "light" }}
              value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
          </div>
          <div>
            <label className="text-slate-500 text-xs mb-1 block">Start Time ({bizAbbr})</label>
            <input className={inputCls} type="time" style={{ colorScheme: "light" }}
              value={form.startTime} onChange={e => setForm(f => ({ ...f, startTime: e.target.value }))} />
          </div>
          <div>
            <label className="text-slate-500 text-xs mb-1 block">Duration (min)</label>
            <input className={inputCls} type="number"
              value={form.duration} onChange={e => setForm(f => ({ ...f, duration: parseInt(e.target.value) || 60 }))} />
          </div>
          <div>
            <label className="text-slate-500 text-xs mb-1 block">Amount</label>
            <div className="flex gap-2">
              <select className={`${inputCls} shrink-0`} style={{ colorScheme: "light", width: "78px" }}
                value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value }))}>
                {CURRENCIES.map(c => <option key={c.code} value={c.code}>{c.label}</option>)}
              </select>
              <input className={inputCls} type="text" inputMode="numeric"
                value={form.amount}
                onChange={e => setForm(f => ({ ...f, amount: parseInt(e.target.value.replace(/\D/g, ""), 10) || 0 }))} />
            </div>
          </div>
          <div>
            <label className="text-slate-500 text-xs mb-1 block">Payment Method</label>
            <select className={inputCls} style={{ colorScheme: "light" }}
              value={form.paymentMethod} onChange={e => setForm(f => ({ ...f, paymentMethod: e.target.value }))}>
              <option value="esewa">eSewa</option>
              <option value="paypal">PayPal</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>
          </div>
          <div>
            <label className="text-slate-500 text-xs mb-1 block">Payment Status</label>
            <select className={inputCls} style={{ colorScheme: "light" }}
              value={form.paymentStatus} onChange={e => setForm(f => ({ ...f, paymentStatus: e.target.value }))}>
              <option value="unpaid">Unpaid</option>
              <option value="paid">Paid</option>
            </select>
          </div>
          <div className="col-span-2">
            <label className="text-slate-500 text-xs mb-1 block">Notes (optional)</label>
            <textarea className={`${inputCls} resize-none`} rows={2}
              value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
          </div>
        </div>

        {error && <p className="text-red-600 text-sm mt-3">{error}</p>}

        <div className="flex gap-3 mt-4">
          <button onClick={onClose} className="btn-ghost flex-1" disabled={saving}>Cancel</button>
          <button onClick={save} className="btn-gold flex-1" disabled={saving}>
            {saving ? "Saving…" : "Book Follow-up"}
          </button>
        </div>
      </div>
    </div>
  );
}
