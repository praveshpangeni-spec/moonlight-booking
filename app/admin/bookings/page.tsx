"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { format } from "date-fns";
import { SERVICE_LABELS, type ServiceType } from "@/lib/database.types";
import { serviceName } from "@/lib/service-name";
import { CheckCircle, Wallet, MessageCircle, ChevronDown, ChevronUp, Search, Plus, Pencil, Save, X, Trash2, Calendar as CalendarIcon } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { toWaNumber, tzForCountry, countryByName, COUNTRIES } from "@/lib/countries";
import { tzToTz, fmt12 as tzFmt12, getTzAbbr, todayIn, currentTimeIn, COMMON_TIMEZONES, tzLabel } from "@/lib/timezone";
import { buildTzOptions } from "@/lib/tz-options";
import SearchableSelect from "@/components/SearchableSelect";
import { useBusiness } from "@/lib/business";
import toast from "react-hot-toast";
import { useRefreshOnFocus } from "@/lib/use-refresh";
import BirthDatePicker from "@/components/BirthDatePicker";
import { addToCalendar, markCalendarPaid, deleteCalendarEvent, updateCalendarEvent } from "@/lib/calendar";
import { bookingWhatsappMessage } from "@/lib/whatsapp";
import { adToBs } from "@/lib/nepali-date";
import { CURRENCIES, formatMoney } from "@/lib/currency";
import type { FamilyMember } from "@/lib/booking-types";

type Status = "upcoming" | "all" | "pending" | "confirmed" | "completed" | "cancelled";

interface Booking {
  id: string;
  date: string;
  start_time: string;
  duration_minutes: number;
  status: string;
  payment_status: string;
  payment_method: string | null;
  payment_reference: string | null;
  amount: number;
  currency: string | null;
  service_type: string;
  client_notes: string | null;
  admin_notes: string | null;
  clients: { id: string; name: string; phone: string; birth_date: string | null; birth_time: string | null; birth_place: string; current_location: string | null; timezone: string | null; gender: string | null } | null;
}

const STATUS_TABS: { key: Status; label: string }[] = [
  { key: "upcoming", label: "Upcoming" },
  { key: "all", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "confirmed", label: "Confirmed" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
];

const STATUS_COLOR: Record<string, string> = {
  pending:   "bg-amber-500/20 text-amber-600",
  confirmed: "bg-green-500/20 text-green-700",
  completed: "bg-slate-500/20 text-slate-600",
  cancelled: "bg-red-500/20 text-red-600",
};

const ACTIVE_SERVICES: ServiceType[] = ["birth_chart", "compatibility"];

// Payment methods offered.
const PAYMENT_METHODS = [
  { value: "esewa",         label: "eSewa" },
  { value: "paypal",        label: "PayPal" },
  { value: "bank_transfer", label: "Bank Transfer" },
];

const EMPTY_FAMILY_MEMBER: FamilyMember = { name: "", birthDate: "", birthTime: "", birthPlace: "", gender: "" };

const DEFAULT_ADD = {
  clientName: "", clientPhone: "", clientCountryCode: "+977",
  clientBirthDate: "", clientBirthDateLabel: "", clientBirthTime: "", clientBirthPlace: "",
  clientCurrentLocation: "",
  clientTimezone: "",
  familyMembers: [] as FamilyMember[],
  service: "birth_chart" as ServiceType,
  date: format(new Date(), "yyyy-MM-dd"),
  slotMode: "auto" as "auto" | "custom",  // "auto" = pick from availability, "custom" = manual time+duration
  startTime: "",
  duration: 60,
  amount: SERVICE_LABELS.birth_chart.price,
  currency: "NPR",
  status: "confirmed",
  paymentMethod: "esewa",
  paymentStatus: "unpaid",
  notes: "",
};

// Client locations are a bare country now, but older rows are "City, Country".
// Both resolve to the same country, so legacy rows still get a timezone.
function clientLocationCountry(loc: string | null | undefined): string | undefined {
  return countryByName(loc)?.name ?? countryByName(loc?.split(",").pop())?.name;
}

// The country's primary zone — multi-zone countries fall back to the main one,
// same default the public booking flow uses.
function clientLocationTz(loc: string | null | undefined): string | undefined {
  return tzForCountry(clientLocationCountry(loc));
}

// Add minutes to an HH:MM time, wrapping within a 24h day (display only).
function addMinutesToTime(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  let total = (((h * 60 + m + mins) % 1440) + 1440) % 1440;
  return `${Math.floor(total / 60).toString().padStart(2, "0")}:${(total % 60).toString().padStart(2, "0")}`;
}

function LabelRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-slate-500 text-xs mb-1 block">{label}</label>
      {children}
    </div>
  );
}

export default function BookingsPage() {
  const { biz, settings, services, serviceByKey } = useBusiness();
  const bizAbbr = getTzAbbr(biz.timezone);
  const activeServices = services.filter(s => s.active);
  const svcPrice    = (key: string) => serviceByKey(key)?.price ?? SERVICE_LABELS[key as ServiceType]?.price ?? 0;
  const svcDuration = (key: string) => serviceByKey(key)?.duration_minutes ?? SERVICE_LABELS[key as ServiceType]?.duration ?? 60;
  // Blank form, starting on a service this business actually offers at its own price.
  const newAddForm = () => {
    const service = (activeServices.find(s => s.key === DEFAULT_ADD.service) ?? activeServices[0])?.key as ServiceType ?? DEFAULT_ADD.service;
    return { ...DEFAULT_ADD, service, amount: Number(svcPrice(service)), duration: svcDuration(service), currency: biz.currency || "NPR" };
  };
  // Business timezone first, then the shortcuts, then every remaining IANA
  // zone — searchable by city or country name.
  const bookingTimezones = useMemo(
    () => buildTzOptions([
      { value: biz.timezone, label: `Business — ${tzLabel(biz.timezone)}` },
      ...COMMON_TIMEZONES,
    ]),
    [biz.timezone],
  );
  // For the "third zone" preview rows — business time and Nepal already have
  // their own rows, so offering them again would be redundant.
  const otherTimezones = useMemo(
    () => bookingTimezones.filter(z => z.value !== biz.timezone && z.value !== "Asia/Kathmandu"),
    [bookingTimezones, biz.timezone],
  );
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [filter, setFilter] = useState<Status>("upcoming");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Add booking form
  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState(newAddForm);
  const [addSaving, setAddSaving] = useState(false);
  const [addError, setAddError] = useState("");
  const [addAvailSlots, setAddAvailSlots] = useState<string[]>([]);
  const [addSlotsLoading, setAddSlotsLoading] = useState(false);
  const [addPreviewTz, setAddPreviewTz] = useState("America/Denver");
  // Timezone the admin enters/views slot times in (converted to Toronto for storage). Default Toronto (EDT).
  const [bookTz, setBookTz] = useState(biz.timezone);

  // Edit booking
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    date: "", startTime: "", duration: "", status: "", paymentMethod: "", paymentStatus: "", amount: "", currency: "NPR", adminNotes: "", service: "",
    clientName: "", clientPhone: "", clientBirthDate: "", clientBirthTime: "", clientBirthPlace: "", clientCurrentLocation: "", clientTimezone: "",
  });
  const [editSaving, setEditSaving] = useState(false);
  // Timezone the admin types the edited date/time in (converted back to the
  // business timezone on save), plus the third zone shown in the preview.
  const [editTz, setEditTz] = useState(biz.timezone);
  const [editPreviewTz, setEditPreviewTz] = useState("America/Denver");

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("bookings")
      .select("*, clients(id, name, phone, birth_date, birth_time, birth_place, current_location, timezone, gender)")
      .eq("business_id", biz.id)
      .order("date", { ascending: false })
      .order("start_time", { ascending: false });
    if (error) toast.error("Could not load bookings. Check your connection.");
    else setBookings((data as Booking[]) || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useRefreshOnFocus(load);

  // ── Workflow actions ────────────────────────────────────────────────
  const [confirmingPayment, setConfirmingPayment] = useState<string | null>(null);

  const confirmPayment = async (b: Booking) => {
    await supabase.from("bookings").update({ payment_status: "paid", status: "confirmed" }).eq("id", b.id);
    setConfirmingPayment(null);
    // Update the calendar event's title from Unpaid → Paid
    if (b.clients?.name) {
      markCalendarPaid({ name: b.clients.name, date: b.date, startTime: b.start_time, businessId: biz.id });
    }
    load();
  };

  const markDone = async (id: string) => {
    await supabase.from("bookings").update({ status: "completed" }).eq("id", id);
    load();
  };

  // Returns true when the consultation window has fully passed (Toronto time).
  const isPastConsultation = (b: Booking): boolean => {
    const nowDate = todayIn(biz.timezone);
    const nowTime = currentTimeIn(biz.timezone);
    if (b.date < nowDate) return true;
    if (b.date > nowDate) return false;
    const [h, m] = b.start_time.split(":").map(Number);
    const endMins = h * 60 + m + b.duration_minutes;
    const endH = Math.floor(endMins / 60).toString().padStart(2, "0");
    const endM = (endMins % 60).toString().padStart(2, "0");
    return nowTime >= `${endH}:${endM}`;
  };

  // Fetch available 60-min slots for the selected date, displayed in the chosen bookTz.
  // Availability is stored in Toronto time, so we query the Toronto date range that
  // covers the selected local day, then convert each slot into bookTz for display.
  useEffect(() => {
    if (!showAdd || !addForm.date) return;
    let cancelled = false;
    const fetchSlots = async () => {
      setAddSlotsLoading(true);
      setAddAvailSlots([]);
      setAddForm(f => ({ ...f, startTime: "" }));

      const fromDate = tzToTz(addForm.date, "00:00", bookTz, biz.timezone).date;
      const toDate   = tzToTz(addForm.date, "23:59", bookTz, biz.timezone).date;

      const [{ data: avail }, { data: existing }] = await Promise.all([
        supabase.from("availability").select("*").eq("business_id", biz.id)
          .gte("date", fromDate).lte("date", toDate).eq("is_blocked", false),
        supabase.from("bookings").select("date, start_time, duration_minutes").eq("business_id", biz.id)
          .gte("date", fromDate).lte("date", toDate).neq("status", "cancelled"),
      ]);
      if (cancelled) return;

      // Booked ranges per Toronto date (minutes from midnight)
      const bookedByDate: Record<string, { start: number; end: number }[]> = {};
      for (const b of existing || []) {
        const [h, m] = b.start_time.split(":").map(Number);
        const s = h * 60 + m;
        if (!bookedByDate[b.date]) bookedByDate[b.date] = [];
        bookedByDate[b.date].push({ start: s, end: s + b.duration_minutes });
      }

      const seen = new Set<string>();
      const slots: string[] = [];
      for (const win of avail || []) {
        const [sh, sm] = win.start_time.split(":").map(Number);
        const [eh, em] = win.end_time.split(":").map(Number);
        const bookedRanges = bookedByDate[win.date] || [];
        let cur = sh * 60 + sm;
        const winEnd = eh * 60 + em;
        while (cur + 60 <= winEnd) {
          const end = cur + 60;
          const conflict = bookedRanges.some(b => !(end <= b.start || cur >= b.end));
          if (!conflict) {
            const torontoTime = `${Math.floor(cur / 60).toString().padStart(2, "0")}:${(cur % 60).toString().padStart(2, "0")}`;
            const { date: localDate, time: localTime } = tzToTz(win.date, torontoTime, biz.timezone, bookTz);
            if (localDate === addForm.date && !seen.has(localTime)) {
              seen.add(localTime);
              slots.push(localTime);
            }
          }
          cur += 60;
        }
      }
      slots.sort();
      setAddAvailSlots(slots);
      setAddSlotsLoading(false);
    };
    fetchSlots();
    return () => { cancelled = true; };
  }, [addForm.date, showAdd, bookTz]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Add booking ────────────────────────────────────────────────────
  const handleAddServiceChange = (service: ServiceType) => {
    setAddForm(f => ({ ...f, service, amount: Number(svcPrice(service)), duration: svcDuration(service) }));
  };

  const handleAddBooking = async () => {
    setAddError("");
    const { clientName, clientPhone, clientCountryCode, clientBirthDate, clientBirthPlace, clientCurrentLocation, service, date, startTime } = addForm;
    if (!clientName.trim())        { setAddError("Client name is required"); return; }
    if (clientPhone.length < 6)    { setAddError("Valid phone number is required"); return; }
    if (!clientBirthDate)          { setAddError("Client birth date is required"); return; }
    if (!clientBirthPlace.trim())  { setAddError("Client birth place is required"); return; }
    if (!date || !startTime)       { setAddError("Date and start time are required"); return; }
    if (addForm.slotMode === "custom" && (!addForm.duration || addForm.duration < 5)) {
      setAddError("Enter a valid duration (minutes)"); return;
    }
    for (let i = 0; i < addForm.familyMembers.length; i++) {
      const m = addForm.familyMembers[i];
      if (!m.name.trim())        { setAddError(`Family member ${i + 1}: name is required`); return; }
      if (!m.birthDate)          { setAddError(`Family member ${i + 1}: birth date is required`); return; }
      if (!m.birthPlace.trim())  { setAddError(`Family member ${i + 1}: birth place is required`); return; }
    }

    setAddSaving(true);
    try {
      const fullPhone = `${clientCountryCode}${clientPhone.replace(/\D/g, "")}`;

      // Convert the entered local (bookTz) date+time into business storage time
      const tor = tzToTz(addForm.date, addForm.startTime, bookTz, biz.timezone);
      const durationMinutes = addForm.slotMode === "custom"
        ? (addForm.duration || svcDuration(addForm.service))
        : svcDuration(addForm.service);

      // Primary booker + each family member — same slot, own client + booking
      // + calendar event. A phone number never identifies a single person, so
      // every person always gets a fresh client record (no lookup/merge by phone).
      const people = [
        { name: clientName, birthDate: clientBirthDate, birthTime: addForm.clientBirthTime, birthPlace: clientBirthPlace, gender: "" },
        ...addForm.familyMembers,
      ];

      for (const person of people) {
        const { data: newClient, error: cErr } = await supabase.from("clients")
          .insert({
            business_id: biz.id,
            name: person.name.trim(),
            phone: fullPhone,
            birth_date: person.birthDate,
            birth_time: person.birthTime?.trim() || null,
            birth_place: person.birthPlace.trim(),
            gender: person.gender?.trim() || null,
            current_location: clientCurrentLocation.trim() || null,
            timezone: addForm.clientTimezone.trim() || null,
            source: "web" as const,
          } as never)
          .select("id").single();
        if (cErr) { setAddError(cErr.message); setAddSaving(false); return; }
        const clientId: string = newClient!.id;

        const { error: bErr } = await supabase.from("bookings").insert({
          business_id: biz.id,
          client_id: clientId,
          service_type: addForm.service,
          date: tor.date,
          start_time: tor.time,
          duration_minutes: durationMinutes,
          status: addForm.status as any,
          amount: addForm.amount,
          currency: addForm.currency,
          payment_status: addForm.paymentStatus as any,
          payment_method: addForm.paymentMethod as any,
          source: "web" as const,
          admin_notes: addForm.notes.trim() || null,
        });
        if (bErr) { setAddError(bErr.message); setAddSaving(false); return; }

        // Block the owner's Google Calendar (fire-and-forget, one event per person)
        addToCalendar({
          name: person.name.trim(),
          date: tor.date,
          startTime: tor.time,
          durationMinutes,
          service: serviceName(services, addForm.service),
          notes: addForm.notes.trim() || undefined,
          paymentStatus: addForm.paymentStatus,
          businessId: biz.id,
        });
      }

      setShowAdd(false);
      setAddForm(newAddForm());
      setBookTz(biz.timezone);
      load();
    } catch (e: any) {
      setAddError(e.message);
    }
    setAddSaving(false);
  };

  const addFamilyMember = () =>
    setAddForm(f => ({ ...f, familyMembers: [...f.familyMembers, { ...EMPTY_FAMILY_MEMBER }] }));
  const updateFamilyMember = (i: number, m: FamilyMember) =>
    setAddForm(f => ({ ...f, familyMembers: f.familyMembers.map((existing, idx) => (idx === i ? m : existing)) }));
  const removeFamilyMember = (i: number) =>
    setAddForm(f => ({ ...f, familyMembers: f.familyMembers.filter((_, idx) => idx !== i) }));

  // ── Edit booking ───────────────────────────────────────────────────
  const startEdit = (b: Booking) => {
    setEditingId(b.id);
    // Stored values are in the business timezone, so start editing in it.
    setEditTz(biz.timezone);
    setEditPreviewTz("America/Denver");
    setEditForm({
      service:          b.service_type,
      date:             b.date,
      startTime:        b.start_time,
      duration:         String(b.duration_minutes),
      status:           b.status,
      paymentMethod:    b.payment_method || "esewa",
      paymentStatus:    b.payment_status,
      amount:           String(b.amount),
      currency:         b.currency || "NPR",
      adminNotes:       b.admin_notes || "",
      clientName:       b.clients?.name || "",
      clientPhone:      b.clients?.phone || "",
      clientBirthDate:  b.clients?.birth_date || "",
      clientBirthTime:  b.clients?.birth_time || "",
      clientBirthPlace: b.clients?.birth_place || "",
      // normalize a legacy "City, Country" value to the country itself
      clientCurrentLocation: clientLocationCountry(b.clients?.current_location) ?? b.clients?.current_location ?? "",
      // prefer the explicit stored zone; fall back to the country's default for older rows
      clientTimezone: b.clients?.timezone || clientLocationTz(b.clients?.current_location) || "",
    });
  };

  // Switching the editing timezone re-expresses the SAME instant in the new
  // zone rather than reinterpreting the digits, so picking a zone never
  // silently moves the appointment.
  const changeEditTz = (tz: string) => {
    setEditForm(f => {
      if (!f.date || !f.startTime) return f;
      const conv = tzToTz(f.date, f.startTime, editTz, tz);
      return { ...f, date: conv.date, startTime: conv.time };
    });
    setEditTz(tz);
  };

  const deleteBooking = async (b: Booking) => {
    const clientName = b.clients?.name ?? "this client";
    if (!confirm(`Permanently delete booking for ${clientName}? This cannot be undone.`)) return;
    await supabase.from("bookings").delete().eq("id", b.id);
    // Remove its calendar event
    if (b.clients?.name) {
      deleteCalendarEvent({ name: b.clients.name, date: b.date, startTime: b.start_time, businessId: biz.id });
    }
    setExpanded(null);
    load();
  };

  const handleSaveEdit = async (b: Booking) => {
    setEditSaving(true);
    const newDuration = parseInt(editForm.duration) || 60;
    // The form holds the time in `editTz`; storage is always business time.
    const stored = tzToTz(editForm.date, editForm.startTime, editTz, biz.timezone);
    const { error } = await supabase.from("bookings").update({
      service_type:     editForm.service as ServiceType,
      date:             stored.date,
      start_time:       stored.time,
      duration_minutes: newDuration,
      status:           editForm.status as any,
      payment_method:   editForm.paymentMethod as any,
      payment_status:   editForm.paymentStatus as any,
      amount:           parseInt(editForm.amount) || 0,
      currency:         editForm.currency,
      admin_notes:      editForm.adminNotes.trim() || null,
    }).eq("id", b.id);
    if (error) {
      toast.error(`Not saved: ${error.message}`);
      setEditSaving(false);
      return;
    }

    // Update the linked client's details too
    if (b.clients?.id) {
      await supabase.from("clients").update({
        name:        editForm.clientName.trim(),
        phone:       editForm.clientPhone.trim(),
        birth_date:  editForm.clientBirthDate || null,
        birth_time:  editForm.clientBirthTime || null,
        birth_place: editForm.clientBirthPlace.trim() || null,
        current_location: editForm.clientCurrentLocation.trim() || null,
        timezone: editForm.clientTimezone.trim() || null,
      }).eq("id", b.clients.id);
    }
    // Move / retitle its calendar event (found by original name + date + time)
    if (b.clients?.name) {
      updateCalendarEvent({
        name: b.clients.name,
        origDate: b.date,
        origStartTime: b.start_time,
        date: stored.date,
        startTime: stored.time,
        durationMinutes: newDuration,
        paymentStatus: editForm.paymentStatus,
        businessId: biz.id,
      });
    }
    setEditingId(null);
    setEditSaving(false);
    load();
  };

  // ── Helpers ────────────────────────────────────────────────────────
  const fmt12 = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return `${h > 12 ? h - 12 : h === 0 ? 12 : h}:${String(m).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
  };

  const fmtAmount = (b: Booking) => formatMoney(b.amount, b.currency);

  const isUpcoming = (b: Booking) =>
    b.status !== "cancelled" && b.status !== "completed" && !isPastConsultation(b);

  const inTab = (b: Booking) =>
    filter === "all" || (filter === "upcoming" ? isUpcoming(b) : b.status === filter);

  // Searching from Upcoming looks through every booking, so past clients are findable.
  const filtered = bookings.filter(b =>
    search.trim()
      ? (filter === "upcoming" || inTab(b)) &&
        (b.clients?.name.toLowerCase().includes(search.trim().toLowerCase()) || b.clients?.phone.includes(search.trim()))
      : inTab(b)
  );
  // Next session first when looking ahead; most recent first otherwise.
  if (filter === "upcoming" && !search.trim()) filtered.reverse();

  const inputCls = "w-full bg-[#f1f3fa] border border-[#e4e7f2] rounded-xl px-3 py-2 text-slate-800 text-sm outline-none focus:border-purple-500 transition-all";
  const selectCls = `${inputCls}`;

  // Duration used for the time-preview end times
  const addDur = addForm.slotMode === "custom"
    ? (addForm.duration || 0)
    : svcDuration(addForm.service);

  // The chosen input timezone + the entered time converted to Toronto (for preview + storage)
  const bookTzAbbr = getTzAbbr(bookTz);
  const bookToronto = (addForm.date && addForm.startTime)
    ? tzToTz(addForm.date, addForm.startTime, bookTz, biz.timezone)
    : null;

  // Same three values for the edit form's preview: the edited time converted
  // back to business storage time, its duration, and the client's own zone.
  const editDur = parseInt(editForm.duration) || 60;
  const editStored = (editForm.date && editForm.startTime)
    ? tzToTz(editForm.date, editForm.startTime, editTz, biz.timezone)
    : null;
  const editClientTz = editForm.clientTimezone || clientLocationTz(editForm.clientCurrentLocation);
  // Plain country list, used by the Add form (no pre-existing value to preserve).
  const countryOptions = COUNTRIES.map(c => ({ value: c.name, label: c.name, prefix: c.flag, keywords: c.code }));
  // Country list for the edit form. A legacy free-text location that isn't a
  // known country is kept as its own entry so editing can't silently drop it.
  const editLocationOptions = (() => {
    const opts = COUNTRIES.map(c => ({ value: c.name, label: c.name, prefix: c.flag, keywords: c.code }));
    const loc = editForm.clientCurrentLocation.trim();
    if (!loc || opts.some(o => o.value === loc)) return opts;
    return [{ value: loc, label: `${loc} (as entered)`, prefix: "📍", keywords: "" }, ...opts];
  })();

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto">
      <PageHeader
        icon={CalendarIcon}
        title="Bookings"
        subtitle={`${filtered.length} ${filtered.length === 1 ? "booking" : "bookings"}`}
        actions={
          <button
            onClick={() => { setShowAdd(p => !p); setAddError(""); setAddAvailSlots([]); setAddForm(newAddForm()); setBookTz(biz.timezone); }}
            className={`flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded-xl border transition-all ${
              showAdd ? "border-purple-500 bg-purple-500/10 text-purple-700" : "border-[#e4e7f2] text-slate-700 hover:border-purple-500/40"
            }`}
          >
            <Plus size={15} /> New Booking
          </button>
        }
      />

      {/* ── Add Booking Form ── */}
      {showAdd && (
        <div className="cosmic-card p-5 mb-6">
          <h2 className="text-slate-900 font-semibold mb-4 flex items-center gap-2">
            <Plus size={16} className="text-amber-600" /> Add Manual Booking
          </h2>

          {/* Client info */}
          <p className="text-slate-500 text-xs font-bold uppercase tracking-wider mb-3">Client</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
            <LabelRow label="Name *">
              <input className={inputCls} placeholder="Full name" value={addForm.clientName}
                onChange={e => setAddForm(f => ({ ...f, clientName: e.target.value }))} />
            </LabelRow>
            <LabelRow label="Phone *">
              <div className="flex gap-2">
                <input className={inputCls} style={{ width: "90px" }} placeholder="+977"
                  value={addForm.clientCountryCode}
                  onChange={e => {
                    let v = e.target.value.replace(/[^\d+]/g, "");
                    if (v && !v.startsWith("+")) v = "+" + v;
                    setAddForm(f => ({ ...f, clientCountryCode: v.slice(0, 6) }));
                  }} />
                <input className={inputCls} type="tel" placeholder="Phone" inputMode="numeric"
                  value={addForm.clientPhone}
                  onChange={e => setAddForm(f => ({ ...f, clientPhone: e.target.value.replace(/\D/g, "").slice(0, 15) }))} />
              </div>
            </LabelRow>
            <div className="sm:col-span-2">
              <LabelRow label="Birth Date * (Nepali BS / English AD)">
                <BirthDatePicker
                  value={addForm.clientBirthDate}
                  lang="en"
                  onChange={(adDate, label) =>
                    setAddForm(f => ({ ...f, clientBirthDate: adDate, clientBirthDateLabel: label }))}
                />
                {addForm.clientBirthDateLabel && (
                  <p className="text-purple-700 text-xs mt-1">✓ {addForm.clientBirthDateLabel}</p>
                )}
              </LabelRow>
            </div>
            <LabelRow label="Birth Time (if known)">
              <input className={inputCls} type="time" style={{ colorScheme: "light" }}
                value={addForm.clientBirthTime}
                onChange={e => setAddForm(f => ({ ...f, clientBirthTime: e.target.value }))} />
            </LabelRow>
            <LabelRow label="Birth Place *">
              <input className={inputCls} placeholder="City, District"
                value={addForm.clientBirthPlace}
                onChange={e => setAddForm(f => ({ ...f, clientBirthPlace: e.target.value }))} />
            </LabelRow>
            <LabelRow label="Current Location (Country)">
              <SearchableSelect compact
                value={addForm.clientCurrentLocation}
                onChange={v => setAddForm(f => ({ ...f, clientCurrentLocation: v, clientTimezone: tzForCountry(v) || f.clientTimezone }))}
                options={countryOptions}
                placeholder="Select country"
                searchPlaceholder="Type a country name..."
              />
            </LabelRow>
            <LabelRow label="Client's Time Zone">
              <SearchableSelect compact
                value={addForm.clientTimezone}
                onChange={v => setAddForm(f => ({ ...f, clientTimezone: v }))}
                options={bookingTimezones}
                placeholder="Select timezone"
                searchPlaceholder="Type a city or country..."
              />
            </LabelRow>
          </div>

          {/* Family members — same slot, own birth details. Booked with the primary
              client above; the "Add" button always stays last in this section. */}
          {addForm.familyMembers.length > 0 && (
            <div className="space-y-3 mb-3">
              {addForm.familyMembers.map((m, i) => (
                <div key={i} className="border border-[#e4e7f2] rounded-xl p-3 space-y-2 bg-slate-50">
                  <div className="flex items-center justify-between">
                    <p className="text-purple-700 text-xs font-semibold">Family Member {i + 1}</p>
                    <button type="button" onClick={() => removeFamilyMember(i)}
                      className="flex items-center gap-1 text-red-600 hover:text-red-300 text-xs transition-all">
                      <Trash2 size={12} /> Remove
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <LabelRow label="Name *">
                      <input className={inputCls} placeholder="Full name"
                        value={m.name} onChange={e => updateFamilyMember(i, { ...m, name: e.target.value })} />
                    </LabelRow>
                    <LabelRow label="Birth Time (if known)">
                      <input className={inputCls} type="time" style={{ colorScheme: "light" }}
                        value={m.birthTime} onChange={e => updateFamilyMember(i, { ...m, birthTime: e.target.value })} />
                    </LabelRow>
                    <div className="sm:col-span-2">
                      <LabelRow label="Birth Date * (Nepali BS / English AD)">
                        <BirthDatePicker
                          value={m.birthDate}
                          lang="en"
                          onChange={(adDate) => updateFamilyMember(i, { ...m, birthDate: adDate })}
                        />
                      </LabelRow>
                    </div>
                    <LabelRow label="Birth Place *">
                      <input className={inputCls} placeholder="City, District"
                        value={m.birthPlace} onChange={e => updateFamilyMember(i, { ...m, birthPlace: e.target.value })} />
                    </LabelRow>
                    <LabelRow label="Gender">
                      <div className="flex gap-2">
                        {[{ val: "male", label: "Male" }, { val: "female", label: "Female" }, { val: "other", label: "Other" }].map(({ val, label }) => (
                          <button key={val} type="button" onClick={() => updateFamilyMember(i, { ...m, gender: val })}
                            className={`flex-1 py-1.5 px-2 rounded-lg border text-xs transition-all ${
                              m.gender === val
                                ? "border-purple-500 bg-purple-500/10 text-purple-700"
                                : "border-[#e4e7f2] text-slate-600 hover:border-[#d3d8ea]"
                            }`}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </LabelRow>
                  </div>
                </div>
              ))}
            </div>
          )}
          <button type="button" onClick={addFamilyMember}
            className="flex items-center justify-center gap-2 w-full py-2 mb-4 rounded-xl border border-dashed border-[#d3d8ea] text-purple-700 text-xs font-medium hover:border-purple-500/50 hover:bg-purple-500/5 transition-all">
            <Plus size={14} /> Add a Family Member
          </button>

          {/* Booking info */}
          <p className="text-slate-500 text-xs font-bold uppercase tracking-wider mb-3">Session</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            <LabelRow label="Service">
              <select className={selectCls} style={{ colorScheme: "light" }}
                value={addForm.service}
                onChange={e => handleAddServiceChange(e.target.value as ServiceType)}>
                {(activeServices.length > 0
                  ? activeServices.map(s => ({ key: s.key, label: s.name_en }))
                  : ACTIVE_SERVICES.map(s => ({ key: s, label: SERVICE_LABELS[s].en }))
                ).map(o => (
                  <option key={o.key} value={o.key}>{o.label}</option>
                ))}
              </select>
            </LabelRow>
            <LabelRow label="Amount">
              <div className="flex gap-2">
                <select className={`${selectCls} shrink-0`} style={{ colorScheme: "light", width: "90px" }}
                  value={addForm.currency}
                  onChange={e => setAddForm(f => ({ ...f, currency: e.target.value }))}>
                  {CURRENCIES.map(c => <option key={c.code} value={c.code}>{c.label}</option>)}
                </select>
                <input className={inputCls} type="text" inputMode="numeric" value={addForm.amount}
                  onChange={e => setAddForm(f => ({ ...f, amount: parseInt(e.target.value.replace(/\D/g, ""), 10) || 0 }))} />
              </div>
            </LabelRow>
            <LabelRow label="Date *">
              <input className={inputCls} type="date" style={{ colorScheme: "light" }}
                value={addForm.date}
                onChange={e => setAddForm(f => ({ ...f, date: e.target.value }))} />
            </LabelRow>
            <LabelRow label="Time Zone">
              <SearchableSelect compact
                value={bookTz}
                onChange={setBookTz}
                options={bookingTimezones}
                searchPlaceholder="Type a city or country..."
              />
            </LabelRow>
          </div>

          {/* Slot selection — pick an existing 1-hr slot, or book a custom slot */}
          <div className="mb-3">
            <div className="flex gap-1 bg-[#f1f3fa] border border-[#e4e7f2] rounded-xl p-1 w-fit mb-3">
              {([
                { key: "auto", label: "Available Slots" },
                { key: "custom", label: "Book a Slot" },
              ] as const).map(({ key, label }) => (
                <button key={key} type="button"
                  onClick={() => setAddForm(f => ({
                    ...f, slotMode: key, startTime: "",
                    duration: key === "custom" ? f.duration : svcDuration(f.service),
                  }))}
                  className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    addForm.slotMode === key ? "bg-purple-600 text-white" : "text-slate-600 hover:text-slate-800"
                  }`}>
                  {label}
                </button>
              ))}
            </div>

            {addForm.slotMode === "auto" ? (
              <>
                <label className="text-slate-500 text-xs mb-2 block">Available Slots ({bookTzAbbr}) *</label>
                {addSlotsLoading ? (
                  <p className="text-slate-500 text-sm py-2">Loading slots…</p>
                ) : addAvailSlots.length === 0 ? (
                  <p className="text-slate-500 text-sm py-2">No availability set for this date.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {addAvailSlots.map(t => (
                      <button key={t} type="button"
                        onClick={() => setAddForm(f => ({ ...f, startTime: t }))}
                        className={`px-4 py-2 rounded-xl text-sm font-medium border transition-all ${
                          addForm.startTime === t
                            ? "bg-purple-600 border-purple-500 text-white"
                            : "border-[#e4e7f2] text-slate-700 hover:border-purple-500/50 hover:bg-slate-100"
                        }`}>
                        {tzFmt12(t)}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <LabelRow label={`Start Time (${bookTzAbbr}) *`}>
                  <input className={inputCls} type="time" style={{ colorScheme: "light" }}
                    value={addForm.startTime}
                    onChange={e => setAddForm(f => ({ ...f, startTime: e.target.value }))} />
                </LabelRow>
                <LabelRow label="Duration (minutes) *">
                  <input className={inputCls} type="number" min={5} step={5} placeholder="e.g. 90"
                    value={addForm.duration}
                    onChange={e => setAddForm(f => ({ ...f, duration: parseInt(e.target.value) || 0 }))} />
                </LabelRow>
              </div>
            )}
          </div>

          {/* Timezone preview — shown once a slot / time is selected. All times derive
              from the Toronto storage time, so they're correct regardless of input zone. */}
          {addForm.date && addForm.startTime && bookToronto && (
            <div className="mb-4 p-3 rounded-xl bg-[#f1f3fa] border border-purple-500/20">
              <p className="text-slate-500 text-xs font-bold uppercase tracking-wider mb-2">
                Time Preview
                {addDur > 0 && <span className="text-slate-500 font-normal normal-case ml-1">· {addDur} min</span>}
              </p>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-600">Business ({bizAbbr})</span>
                  <span className="text-slate-900 font-mono">
                    {tzFmt12(bookToronto.time)} – {tzFmt12(addMinutesToTime(bookToronto.time, addDur))} {bizAbbr}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-600">Nepal (NPT)</span>
                  <span className="text-amber-600 font-mono">
                    {(() => {
                      const s = tzToTz(bookToronto.date, bookToronto.time, biz.timezone, "Asia/Kathmandu").time;
                      return `${tzFmt12(s)} – ${tzFmt12(addMinutesToTime(s, addDur))} NPT`;
                    })()}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-sm pt-1 border-t border-[#e4e7f2]">
                  <div className="flex-1 min-w-0">
                    <SearchableSelect compact
                      value={addPreviewTz}
                      onChange={setAddPreviewTz}
                      options={otherTimezones}
                      searchPlaceholder="Type a city or country..."
                    />
                  </div>
                  <span className="text-purple-700 font-mono shrink-0">
                    {(() => {
                      const s = tzToTz(bookToronto.date, bookToronto.time, biz.timezone, addPreviewTz).time;
                      return `${tzFmt12(s)} – ${tzFmt12(addMinutesToTime(s, addDur))} ${getTzAbbr(addPreviewTz)}`;
                    })()}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Payment & status */}
          <p className="text-slate-500 text-xs font-bold uppercase tracking-wider mb-3">Payment & Status</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
            <LabelRow label="Booking Status">
              <select className={selectCls} style={{ colorScheme: "light" }}
                value={addForm.status}
                onChange={e => setAddForm(f => ({ ...f, status: e.target.value }))}>
                <option value="pending">Pending</option>
                <option value="confirmed">Confirmed</option>
              </select>
            </LabelRow>
            <LabelRow label="Payment Method">
              <select className={selectCls} style={{ colorScheme: "light" }}
                value={addForm.paymentMethod}
                onChange={e => setAddForm(f => ({ ...f, paymentMethod: e.target.value }))}>
                {PAYMENT_METHODS.map(p => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </LabelRow>
            <LabelRow label="Payment Status">
              <select className={selectCls} style={{ colorScheme: "light" }}
                value={addForm.paymentStatus}
                onChange={e => setAddForm(f => ({ ...f, paymentStatus: e.target.value }))}>
                <option value="unpaid">Unpaid</option>
                <option value="paid">Paid</option>
              </select>
            </LabelRow>
          </div>

          <LabelRow label="Notes (optional)">
            <textarea className={`${inputCls} resize-none mb-3`} rows={2}
              placeholder="Any notes for this booking..."
              value={addForm.notes}
              onChange={e => setAddForm(f => ({ ...f, notes: e.target.value }))} />
          </LabelRow>

          {addError && <p className="text-red-600 text-sm mb-3">{addError}</p>}

          <div className="flex gap-3">
            <button onClick={() => { setShowAdd(false); setAddError(""); }} className="btn-ghost px-5">Cancel</button>
            <button onClick={handleAddBooking} disabled={addSaving} className="btn-gold px-6">
              {addSaving ? "Saving..." : "Save Booking"}
            </button>
          </div>
        </div>
      )}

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

      {/* Status tabs */}
      <div className="flex gap-2 mb-5 overflow-x-auto pb-1">
        {STATUS_TABS.map(({ key, label }) => (
          <button key={key} onClick={() => setFilter(key)}
            className={`px-4 py-1.5 rounded-xl text-sm font-semibold whitespace-nowrap transition-all ${
              filter === key ? "bg-purple-600 text-white" : "bg-[#ffffff] border border-[#e4e7f2] text-slate-600 hover:text-slate-800"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && bookings.length === 0 ? (
        <div className="text-center text-slate-500 py-12">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="cosmic-card p-12 text-center text-slate-500">{filter === "upcoming" && !search ? "No upcoming bookings" : "No bookings found"}</div>
      ) : (
        <div className="space-y-2">
          {filtered.map(b => {
            const npt = tzToTz(b.date, b.start_time, biz.timezone, "Asia/Kathmandu");
            const day = new Date(b.date + "T12:00");
            const isOpen = expanded === b.id;
            const isEditing = editingId === b.id;

            return (
              <div key={b.id} className="cosmic-card overflow-hidden">
                {/* Summary row */}
                <button
                  className="w-full p-4 text-left flex items-start gap-3 hover:bg-slate-50 transition-all"
                  onClick={() => { setExpanded(isOpen ? null : b.id); if (isEditing) setEditingId(null); }}
                >
                  <div className="w-[118px] shrink-0">
                    <p className="text-slate-700 text-sm font-medium">{format(day, "EEE, MMM d")}</p>
                    {day.getFullYear() !== new Date().getFullYear() && <p className="text-slate-500 text-xs">{day.getFullYear()}</p>}
                    <p className="text-purple-700 text-xs mt-1">{fmt12(b.start_time)} <span className="text-slate-500">{bizAbbr}</span></p>
                    {biz.timezone !== "Asia/Kathmandu" && (
                      <p className="text-amber-600/80 text-xs">{fmt12(npt.time)} <span className="text-slate-500">NPT{npt.date !== b.date && ` · ${format(new Date(npt.date + "T12:00"), "MMM d")}`}</span></p>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-slate-900 font-semibold break-words">{b.clients?.name || "—"}</p>
                    <p className="text-slate-500 text-xs truncate mb-0.5">{serviceName(services, b.service_type, "ne")} · {b.duration_minutes}m</p>
                    <p className="text-amber-600 font-bold text-sm mb-1.5">{fmtAmount(b)}</p>
                    <div className="flex items-center flex-wrap gap-1.5">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLOR[b.status]}`}>{b.status}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        b.payment_status === "paid" ? "bg-green-500/20 text-green-700" : "bg-red-500/20 text-red-600"
                      }`}>{b.payment_status}</span>
                    </div>
                  </div>
                  <div className="shrink-0 pt-0.5">
                    {isOpen ? <ChevronUp size={16} className="text-slate-500" /> : <ChevronDown size={16} className="text-slate-500" />}
                  </div>
                </button>

                {/* Expanded detail */}
                {isOpen && (
                  <div className="px-4 pb-4 border-t border-[#e4e7f2] pt-3">
                    {/* Client details */}
                    {b.clients && !isEditing && (
                      <div className="bg-[#f1f3fa] rounded-xl p-3 mb-3">
                        <p className="text-slate-500 text-xs font-bold uppercase tracking-wider mb-2">Client Details</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
                          {([
                            ["Name", b.clients.name],
                            ["Phone", b.clients.phone],
                            ["Birth Date (AD)", b.clients.birth_date],
                            ["Birth Date (BS)", b.clients.birth_date ? adToBs(b.clients.birth_date) : null],
                            ["Birth Time", b.clients.birth_time ? fmt12(b.clients.birth_time) : null],
                            ["Birth Place", b.clients.birth_place],
                            ["Location", b.clients.current_location],
                            ["Gender", b.clients.gender],
                          ] as [string, string | null][]).filter(([, v]) => v).map(([label, v]) => (
                            <div key={label} className="flex justify-between gap-3">
                              <span className="text-slate-500">{label}</span>
                              <span className="text-slate-800 text-right">{v}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {b.client_notes && (
                      <div className="bg-[#f1f3fa] rounded-xl p-3 mb-3">
                        <p className="text-slate-500 text-xs mb-1">Client notes</p>
                        <p className="text-slate-700 text-sm">{b.client_notes}</p>
                      </div>
                    )}
                    {b.admin_notes && !isEditing && (
                      <div className="bg-purple-500/5 border border-purple-500/20 rounded-xl p-3 mb-3">
                        <p className="text-slate-500 text-xs mb-1">Admin notes</p>
                        <p className="text-slate-700 text-sm">{b.admin_notes}</p>
                      </div>
                    )}

                    {/* ── Edit form ── */}
                    {isEditing ? (
                      <div className="space-y-3">
                        {/* Client details */}
                        <p className="text-slate-500 text-xs font-bold uppercase tracking-wider">Client</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <LabelRow label="Name">
                            <input className={inputCls}
                              value={editForm.clientName} onChange={e => setEditForm(f => ({ ...f, clientName: e.target.value }))} />
                          </LabelRow>
                          <LabelRow label="Phone">
                            <input className={inputCls} type="tel"
                              value={editForm.clientPhone} onChange={e => setEditForm(f => ({ ...f, clientPhone: e.target.value }))} />
                          </LabelRow>
                          <LabelRow label="Birth Date">
                            <input className={inputCls} type="date" style={{ colorScheme: "light" }}
                              value={editForm.clientBirthDate} onChange={e => setEditForm(f => ({ ...f, clientBirthDate: e.target.value }))} />
                          </LabelRow>
                          <LabelRow label="Birth Time">
                            <input className={inputCls} type="time" style={{ colorScheme: "light" }}
                              value={editForm.clientBirthTime} onChange={e => setEditForm(f => ({ ...f, clientBirthTime: e.target.value }))} />
                          </LabelRow>
                          <LabelRow label="Birth Place">
                            <input className={inputCls} placeholder="City, District"
                              value={editForm.clientBirthPlace} onChange={e => setEditForm(f => ({ ...f, clientBirthPlace: e.target.value }))} />
                          </LabelRow>
                          <LabelRow label="Current Location (Country)">
                            <SearchableSelect compact
                              value={editForm.clientCurrentLocation}
                              onChange={v => setEditForm(f => ({ ...f, clientCurrentLocation: v, clientTimezone: tzForCountry(v) || f.clientTimezone }))}
                              options={editLocationOptions}
                              placeholder="Select country"
                              searchPlaceholder="Type a country name..."
                            />
                          </LabelRow>
                          <LabelRow label="Client's Time Zone">
                            <SearchableSelect compact
                              value={editForm.clientTimezone}
                              onChange={v => setEditForm(f => ({ ...f, clientTimezone: v }))}
                              options={bookingTimezones}
                              placeholder="Select timezone"
                              searchPlaceholder="Type a city or country..."
                            />
                          </LabelRow>
                        </div>

                        {/* Session details */}
                        <p className="text-slate-500 text-xs font-bold uppercase tracking-wider pt-1">Session</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="sm:col-span-2">
                            <LabelRow label="Service">
                              <select className={selectCls} style={{ colorScheme: "light" }}
                                value={editForm.service} onChange={e => setEditForm(f => ({ ...f, service: e.target.value }))}>
                                {[...new Set([b.service_type, ...activeServices.map(s => s.key)])].map(k => (
                                  <option key={k} value={k}>{serviceName(services, k)}</option>
                                ))}
                              </select>
                            </LabelRow>
                          </div>
                          <div className="sm:col-span-2">
                            <LabelRow label="Time Zone (for the date & time below)">
                              <SearchableSelect compact
                                value={editTz}
                                onChange={changeEditTz}
                                options={bookingTimezones}
                                searchPlaceholder="Type a city or country..."
                              />
                            </LabelRow>
                          </div>
                          <LabelRow label={`Date (${getTzAbbr(editTz)})`}>
                            <input className={inputCls} type="date" style={{ colorScheme: "light" }}
                              value={editForm.date} onChange={e => setEditForm(f => ({ ...f, date: e.target.value }))} />
                          </LabelRow>
                          <LabelRow label={`Start Time (${getTzAbbr(editTz)})`}>
                            <input className={inputCls} type="time" style={{ colorScheme: "light" }}
                              value={editForm.startTime} onChange={e => setEditForm(f => ({ ...f, startTime: e.target.value }))} />
                          </LabelRow>
                          <LabelRow label="Duration (min)">
                            <input className={inputCls} type="number"
                              value={editForm.duration} onChange={e => setEditForm(f => ({ ...f, duration: e.target.value }))} />
                          </LabelRow>
                          <LabelRow label="Amount">
                            <div className="flex gap-2">
                              <select className={`${selectCls} shrink-0`} style={{ colorScheme: "light", width: "84px" }}
                                value={editForm.currency}
                                onChange={e => setEditForm(f => ({ ...f, currency: e.target.value }))}>
                                {CURRENCIES.map(c => <option key={c.code} value={c.code}>{c.label}</option>)}
                              </select>
                              <input className={inputCls} type="text" inputMode="numeric"
                                value={editForm.amount}
                                onChange={e => setEditForm(f => ({ ...f, amount: e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "") }))} />
                            </div>
                          </LabelRow>
                          <LabelRow label="Status">
                            <select className={selectCls} style={{ colorScheme: "light" }}
                              value={editForm.status} onChange={e => setEditForm(f => ({ ...f, status: e.target.value }))}>
                              <option value="pending">Pending</option>
                              <option value="confirmed">Confirmed</option>
                              <option value="completed">Completed</option>
                              <option value="cancelled">Cancelled</option>
                            </select>
                          </LabelRow>
                          <LabelRow label="Payment Status">
                            <select className={selectCls} style={{ colorScheme: "light" }}
                              value={editForm.paymentStatus} onChange={e => setEditForm(f => ({ ...f, paymentStatus: e.target.value }))}>
                              <option value="unpaid">Unpaid</option>
                              <option value="paid">Paid</option>
                            </select>
                          </LabelRow>
                          <LabelRow label="Payment Method">
                            <select className={selectCls} style={{ colorScheme: "light" }}
                              value={editForm.paymentMethod} onChange={e => setEditForm(f => ({ ...f, paymentMethod: e.target.value }))}>
                              {PAYMENT_METHODS.map(p => (
                                <option key={p.value} value={p.value}>{p.label}</option>
                              ))}
                            </select>
                          </LabelRow>
                        </div>

                        {/* Time preview — every row derives from the business
                            storage time, so it's right whatever zone was typed in. */}
                        {editStored && (
                          <div className="p-3 rounded-xl bg-[#f1f3fa] border border-purple-500/20">
                            <p className="text-slate-500 text-xs font-bold uppercase tracking-wider mb-2">
                              Time Preview
                              <span className="text-slate-500 font-normal normal-case ml-1">· {editDur} min</span>
                            </p>
                            <div className="space-y-2">
                              <div className="flex items-center justify-between text-sm">
                                <span className="text-slate-600">
                                  Business ({bizAbbr}){editClientTz === biz.timezone && <span className="text-green-700"> · client</span>}
                                </span>
                                <span className="text-slate-900 font-mono">
                                  {tzFmt12(editStored.time)} – {tzFmt12(addMinutesToTime(editStored.time, editDur))} {bizAbbr}
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-sm">
                                <span className="text-slate-600">
                                  Nepal (NPT){editClientTz === "Asia/Kathmandu" && <span className="text-green-700"> · client</span>}
                                </span>
                                <span className="text-amber-600 font-mono">
                                  {(() => {
                                    const s = tzToTz(editStored.date, editStored.time, biz.timezone, "Asia/Kathmandu").time;
                                    return `${tzFmt12(s)} – ${tzFmt12(addMinutesToTime(s, editDur))} NPT`;
                                  })()}
                                </span>
                              </div>
                              {/* Only a distinct row — when the client shares the business or
                                  Nepal zone the row above is marked instead of repeated. */}
                              {editClientTz && editClientTz !== "Asia/Kathmandu" && editClientTz !== biz.timezone && (
                                <div className="flex items-center justify-between text-sm">
                                  <span className="text-slate-600 truncate">
                                    Client · {editForm.clientCurrentLocation || tzLabel(editClientTz)}
                                  </span>
                                  <span className="text-green-700 font-mono shrink-0">
                                    {(() => {
                                      const s = tzToTz(editStored.date, editStored.time, biz.timezone, editClientTz).time;
                                      return `${tzFmt12(s)} – ${tzFmt12(addMinutesToTime(s, editDur))} ${getTzAbbr(editClientTz)}`;
                                    })()}
                                  </span>
                                </div>
                              )}
                              <div className="flex items-center gap-3 text-sm pt-1 border-t border-[#e4e7f2]">
                                <div className="flex-1 min-w-0">
                                  <SearchableSelect compact
                                    value={editPreviewTz}
                                    onChange={setEditPreviewTz}
                                    options={otherTimezones}
                                    searchPlaceholder="Type a city or country..."
                                  />
                                </div>
                                <span className="text-purple-700 font-mono shrink-0">
                                  {(() => {
                                    const s = tzToTz(editStored.date, editStored.time, biz.timezone, editPreviewTz).time;
                                    return `${tzFmt12(s)} – ${tzFmt12(addMinutesToTime(s, editDur))} ${getTzAbbr(editPreviewTz)}`;
                                  })()}
                                </span>
                              </div>
                            </div>
                          </div>
                        )}

                        <LabelRow label="Admin Notes">
                          <textarea className={`${inputCls} resize-none`} rows={2}
                            value={editForm.adminNotes} onChange={e => setEditForm(f => ({ ...f, adminNotes: e.target.value }))} />
                        </LabelRow>
                        <div className="grid grid-cols-2 sm:flex gap-2 pt-1">
                          <button onClick={() => setEditingId(null)}
                            className="flex items-center justify-center gap-1.5 text-sm font-semibold px-3 py-2.5 sm:py-2 rounded-xl border transition-all text-slate-600 bg-slate-100 border-[#e4e7f2] hover:bg-slate-200">
                            <X size={13} /> Cancel
                          </button>
                          <button onClick={() => handleSaveEdit(b)} disabled={editSaving}
                            className="flex items-center justify-center gap-1.5 text-sm font-semibold px-3 py-2.5 sm:py-2 rounded-xl border transition-all text-white bg-purple-600 border-purple-600 hover:bg-purple-500 disabled:opacity-60">
                            <Save size={13} /> {editSaving ? "Saving..." : "Save Changes"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* ── Workflow actions ── */
                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">

                        {/* 1. Payment Confirmed — shown until payment is received */}
                        {b.payment_status !== "paid" && (
                          confirmingPayment === b.id ? (
                            <>
                              <span className="col-span-2 text-slate-600 text-sm">Payment received?</span>
                              <button onClick={() => confirmPayment(b)}
                                className="flex items-center justify-center gap-1.5 text-sm font-semibold px-3 py-2.5 sm:py-2 rounded-xl border transition-all text-green-700 bg-green-500/10 border-green-500/30 hover:bg-green-500/20">
                                <CheckCircle size={13} /> Yes
                              </button>
                              <button onClick={() => setConfirmingPayment(null)}
                                className="flex items-center justify-center gap-1.5 text-sm font-semibold px-3 py-2.5 sm:py-2 rounded-xl border transition-all text-slate-600 bg-slate-100 border-[#e4e7f2] hover:bg-slate-200">
                                <X size={13} /> No
                              </button>
                            </>
                          ) : (
                            <button onClick={() => setConfirmingPayment(b.id)}
                              className="col-span-2 flex items-center justify-center gap-1.5 text-sm font-semibold px-3 py-2.5 sm:py-2 rounded-xl border transition-all text-amber-700 bg-amber-500/10 border-amber-500/30 hover:bg-amber-500/20">
                              <Wallet size={13} /> Payment Confirmed
                            </button>
                          )
                        )}

                        {/* 2. Consultation Done — only available after the allotted time has passed */}
                        {isPastConsultation(b) && b.status !== "completed" && (
                          <button onClick={() => { if (confirm(`Mark consultation for ${b.clients?.name ?? "client"} as done?`)) markDone(b.id); }}
                            className="col-span-2 flex items-center justify-center gap-1.5 text-sm font-semibold px-3 py-2.5 sm:py-2 rounded-xl border transition-all text-purple-700 bg-purple-500/10 border-purple-500/30 hover:bg-purple-500/20">
                            <CheckCircle size={13} /> Consultation Done
                          </button>
                        )}

                        {/* Utility: Edit */}
                        <button onClick={() => startEdit(b)}
                          className="flex items-center justify-center gap-1.5 text-sm font-semibold px-3 py-2.5 sm:py-2 rounded-xl border transition-all text-slate-700 bg-slate-100 border-[#e4e7f2] hover:bg-slate-200">
                          <Pencil size={13} /> Edit
                        </button>

                        {/* Utility: Delete */}
                        <button onClick={() => deleteBooking(b)}
                          className="order-last col-span-2 flex items-center justify-center gap-1.5 text-sm font-semibold px-3 py-2.5 sm:py-2 rounded-xl border transition-all text-red-600 border-transparent hover:bg-red-500/10">
                          <Trash2 size={13} /> Delete
                        </button>

                        {/* Utility: WhatsApp */}
                        {b.clients?.phone && (
                          <a href={`https://wa.me/${toWaNumber(b.clients.phone)}?text=${encodeURIComponent(bookingWhatsappMessage(b.clients.name, b.date, b.start_time, { whatsappNumber: settings.whatsapp_number, template: settings.wa_template, storageTz: biz.timezone, businessName: biz.name, birthDate: b.clients.birth_date, birthDateBs: b.clients.birth_date ? adToBs(b.clients.birth_date) : null, birthTime: b.clients.birth_time, birthPlace: b.clients.birth_place, clientLocation: b.clients.current_location, clientTimezone: b.clients.timezone }))}`}
                            target="_blank"
                            className="flex items-center justify-center gap-1.5 text-sm font-semibold px-3 py-2.5 sm:py-2 rounded-xl border transition-all text-green-700 bg-green-500/10 border-green-500/30 hover:bg-green-500/20">
                            <MessageCircle size={13} /> WhatsApp
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
