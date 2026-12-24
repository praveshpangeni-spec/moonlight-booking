"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useBusiness, type Service } from "@/lib/business";
import { Plus, Save, Trash2, Upload, Settings } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";

// Owner self-service setup: their services (product list) and payment details
// (eSewa number + QR, PayPal link, bank, WhatsApp, international amounts).

const inputCls = "w-full bg-[#f1f3fa] border border-[#e4e7f2] rounded-xl px-3 py-2 text-slate-800 text-sm outline-none focus:border-purple-500 transition-all";
// White, so the boxes stand out on the grey service cards
const svcInputCls = inputCls.replace("bg-[#f1f3fa]", "bg-white");

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label className="text-slate-500 text-xs mb-1 block">{label}</label>
      {children}
      {hint && <p className="text-slate-400 text-[11px] mt-1">{hint}</p>}
    </div>
  );
}

// Numbers are held as text while typing so a field can be cleared and retyped.
const EMPTY_SVC = { name_en: "", name_ne: "", duration_minutes: "60", price: "2500" };

const parseMinutes = (v: string | number) => {
  const n = Math.round(Number(v));
  if (!(n > 0)) throw new Error("Enter the length in minutes");
  return n;
};
const parsePrice = (v: string | number) => {
  const n = Math.round(Number(v)); // booking amounts are whole numbers
  if (v === "" || !(n >= 0)) throw new Error("Enter a price");
  return n;
};

// Stable id stored on bookings. Nepali-only names have no Latin letters to
// build one from, and similar names must not collide, hence the suffix.
function makeKey(name: string, taken: string[]) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/(^_|_$)/g, "") || "service";
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}_${n}`;
  return key;
}

export default function SetupPage() {
  const { biz, reload } = useBusiness();
  const [settings, setSettings] = useState<any>({});
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [newSvc, setNewSvc] = useState(EMPTY_SVC);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    const [{ data: st }, { data: svcs }] = await Promise.all([
      supabase.from("business_settings").select("*").eq("business_id", biz.id).maybeSingle(),
      supabase.from("services").select("*").eq("business_id", biz.id).order("key"),
    ]);
    setSettings(st || {});
    setServices((svcs as Service[]) || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(id);
  }, [notice]);

  const run = async (fn: () => Promise<unknown>, msg?: string) => {
    setError(""); setNotice(""); setBusy(true);
    try { await fn(); await Promise.all([load(), reload()]); if (msg) setNotice(msg); }
    catch (e: any) { setError(e.message); }
    setBusy(false);
  };

  // ── payment settings ─────────────────────────────────────────────
  const saveSettings = () => run(async () => {
    const patch = {
      esewa_id:        settings.esewa_id?.trim() || null,
      paypal_link:     settings.paypal_link?.trim() || null,
      bank_details:    settings.bank_details?.trim() || null,
      whatsapp_number: settings.whatsapp_number?.trim() || null,
      intl_usd_amount: settings.intl_usd_amount === "" || settings.intl_usd_amount == null ? null : Number(settings.intl_usd_amount),
      intl_npr_amount: settings.intl_npr_amount === "" || settings.intl_npr_amount == null ? null : Number(settings.intl_npr_amount),
    };
    const { error } = await supabase.from("business_settings").update(patch).eq("business_id", biz.id);
    if (error) throw new Error(error.message);
  }, "Payment settings saved.");

  // ── eSewa QR upload ──────────────────────────────────────────────
  const onQrFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setError("Please choose an image file"); return; }
    if (file.size > 2 * 1024 * 1024) { setError("Image must be under 2 MB"); return; }
    run(async () => {
      const path = `qr/${biz.id}`;
      const { error } = await supabase.storage.from("public-assets")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw new Error(error.message);
      const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/public-assets/${path}?v=${Date.now()}`;
      const { error: uErr } = await supabase.from("business_settings")
        .update({ esewa_qr_url: url }).eq("business_id", biz.id);
      if (uErr) throw new Error(uErr.message);
    }, "QR code updated.");
  };

  const removeQr = () => run(async () => {
    const { error } = await supabase.from("business_settings")
      .update({ esewa_qr_url: null }).eq("business_id", biz.id);
    if (error) throw new Error(error.message);
  }, "QR removed.");

  // ── services ─────────────────────────────────────────────────────
  const saveService = (s: SvcDraft) => run(async () => {
    if (!s.name_en.trim()) throw new Error("Enter a service name");
    const { error } = await supabase.from("services").update({
      name_en: s.name_en.trim(),
      name_ne: s.name_ne?.trim() || null,
      duration_minutes: parseMinutes(s.duration_minutes),
      price: parsePrice(s.price),
      active: s.active,
    } as never).eq("id", s.id);
    if (error) throw new Error(error.message);
  }, "Service saved.");

  const addService = () => run(async () => {
    const nameNe = newSvc.name_ne.trim();
    const nameEn = newSvc.name_en.trim() || nameNe;
    if (!nameEn) throw new Error("Enter a service name");
    if (services.some(s => s.name_en.trim().toLowerCase() === nameEn.toLowerCase()))
      throw new Error(`You already have a service called "${nameEn}"`);
    const { error } = await supabase.from("services").insert({
      business_id: biz.id,
      key: makeKey(nameEn, services.map(s => s.key)),
      name_en: nameEn,
      name_ne: nameNe || null,
      duration_minutes: parseMinutes(newSvc.duration_minutes),
      price: parsePrice(newSvc.price),
      active: true,
    } as never);
    if (error) throw new Error(error.message);
    setNewSvc(EMPTY_SVC);
  }, "Service added. It is now on your booking page.");

  const deleteService = (s: Service) => {
    if (!confirm(`Delete "${s.name_en}"? Existing bookings keep their records.`)) return;
    run(async () => {
      const { error } = await supabase.from("services").delete().eq("id", s.id);
      if (error) throw new Error(error.message);
    }, "Service deleted.");
  };

  if (loading) return <div className="p-10 text-center text-slate-500">Loading…</div>;

  return (
    <div className="p-4 sm:p-6 max-w-3xl mx-auto">
      <PageHeader icon={Settings} title="Setup" subtitle="Your services and payment details — shown on your booking page" />

      {/* Fixed, so the result is visible wherever on the page the button was */}
      {(error || notice) && (
        <div role="status" onClick={() => { setError(""); setNotice(""); }}
          className={`fixed left-4 right-4 bottom-24 md:bottom-6 z-50 mx-auto max-w-md rounded-xl border bg-white px-4 py-3 text-sm shadow-lg cursor-pointer ${
            error ? "border-red-500/40 text-red-600" : "border-green-500/40 text-green-700"
          }`}>
          {error || notice}
        </div>
      )}

      {/* ── Services ── */}
      <div className="cosmic-card p-5 mb-6">
        <h2 className="text-slate-900 font-semibold mb-4">Services</h2>
        <div className="space-y-2">
          {services.map(s => <SvcRow key={s.id} svc={s} busy={busy} onSave={saveService} onDelete={() => deleteService(s)} />)}

          {/* add */}
          <div className="bg-[#f1f3fa] rounded-xl p-3">
            <p className="text-slate-500 text-[11px] mb-2">Add a new service</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="text-slate-500 text-[10px] block">Name (English)</label>
                <input className={svcInputCls} placeholder="e.g. Tarot Reading" value={newSvc.name_en}
                  onChange={e => setNewSvc(v => ({ ...v, name_en: e.target.value }))} />
              </div>
              <div>
                <label className="text-slate-500 text-[10px] block">Name (नेपाली, optional)</label>
                <input className={svcInputCls} value={newSvc.name_ne}
                  onChange={e => setNewSvc(v => ({ ...v, name_ne: e.target.value }))} />
              </div>
              <div>
                <label className="text-slate-500 text-[10px] block">Minutes</label>
                <input className={svcInputCls} type="number" value={newSvc.duration_minutes}
                  onChange={e => setNewSvc(v => ({ ...v, duration_minutes: e.target.value }))} />
              </div>
              <div>
                <label className="text-slate-500 text-[10px] block">Price ({biz.currency})</label>
                <input className={svcInputCls} type="number" value={newSvc.price}
                  onChange={e => setNewSvc(v => ({ ...v, price: e.target.value }))} />
              </div>
              <button onClick={addService} disabled={busy || !(newSvc.name_en.trim() || newSvc.name_ne.trim())}
                className="col-span-2 sm:col-span-4 flex items-center justify-center gap-1 text-xs font-semibold text-amber-600 bg-amber-500/10 border border-amber-500/30 px-3 py-2 rounded-lg hover:bg-amber-500/20 transition-all disabled:opacity-40">
                <Plus size={13} /> Add service
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ── Payments ── */}
      <div className="cosmic-card p-5">
        <h2 className="text-slate-900 font-semibold mb-4">Payment Details</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          <Field label="eSewa ID / Number">
            <input className={inputCls} value={settings.esewa_id ?? ""}
              onChange={e => setSettings((p: any) => ({ ...p, esewa_id: e.target.value }))} />
          </Field>
          <Field label="PayPal Link" hint="e.g. your PayPal.me or payment link">
            <input className={inputCls} value={settings.paypal_link ?? ""}
              onChange={e => setSettings((p: any) => ({ ...p, paypal_link: e.target.value }))} />
          </Field>
          <Field label="WhatsApp Number" hint="Shown to clients in booking confirmations">
            <input className={inputCls} placeholder="+977…" value={settings.whatsapp_number ?? ""}
              onChange={e => setSettings((p: any) => ({ ...p, whatsapp_number: e.target.value }))} />
          </Field>
          <Field label="Bank Details (optional)">
            <input className={inputCls} value={settings.bank_details ?? ""}
              onChange={e => setSettings((p: any) => ({ ...p, bank_details: e.target.value }))} />
          </Field>
          <Field label="International price (USD)" hint="PayPal amount for clients outside Nepal">
            <input className={inputCls} type="number" value={settings.intl_usd_amount ?? ""}
              onChange={e => setSettings((p: any) => ({ ...p, intl_usd_amount: e.target.value }))} />
          </Field>
          <Field label="International price (NPR)" hint="eSewa amount for clients outside Nepal">
            <input className={inputCls} type="number" value={settings.intl_npr_amount ?? ""}
              onChange={e => setSettings((p: any) => ({ ...p, intl_npr_amount: e.target.value }))} />
          </Field>
        </div>

        {/* QR upload */}
        <div className="mb-4">
          <p className="text-slate-500 text-xs mb-2">eSewa QR Code</p>
          <div className="flex items-center gap-4">
            {settings.esewa_qr_url ? (
              <div className="bg-white rounded-xl p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={settings.esewa_qr_url} alt="eSewa QR" width={110} height={110} className="rounded-lg" />
              </div>
            ) : (
              <div className="w-[110px] h-[110px] rounded-xl border border-dashed border-[#d3d8ea] flex items-center justify-center text-slate-400 text-xs text-center px-2">
                No QR uploaded
              </div>
            )}
            <div className="space-y-2">
              <input ref={fileRef} type="file" accept="image/*" className="hidden"
                onChange={e => onQrFile(e.target.files?.[0])} />
              <button onClick={() => fileRef.current?.click()} disabled={busy}
                className="flex items-center gap-1.5 text-xs font-semibold text-purple-700 bg-purple-500/10 border border-purple-500/30 px-3 py-1.5 rounded-lg hover:bg-purple-500/20 transition-all">
                <Upload size={13} /> {settings.esewa_qr_url ? "Replace QR" : "Upload QR"}
              </button>
              {settings.esewa_qr_url && (
                <button onClick={removeQr} disabled={busy}
                  className="flex items-center gap-1.5 text-xs font-semibold text-red-600 bg-red-500/10 border border-red-500/30 px-3 py-1.5 rounded-lg hover:bg-red-500/20 transition-all">
                  <Trash2 size={13} /> Remove
                </button>
              )}
            </div>
          </div>
        </div>

        <button onClick={saveSettings} disabled={busy} className="btn-gold px-6">
          {busy ? "Saving…" : "Save Payment Details"}
        </button>
      </div>
    </div>
  );
}

type SvcDraft = Omit<Service, "duration_minutes" | "price"> & { duration_minutes: string | number; price: string | number };

function SvcRow({ svc, busy, onSave, onDelete }: {
  svc: Service; busy: boolean;
  onSave: (s: SvcDraft) => void; onDelete: () => void;
}) {
  const [s, setS] = useState<SvcDraft>(svc);
  useEffect(() => { setS(svc); }, [svc]);
  return (
    <div className="bg-[#f1f3fa] rounded-xl p-3 space-y-2">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div>
          <label className="text-slate-500 text-[10px] block">Name (English)</label>
          <input className={svcInputCls} value={s.name_en}
            onChange={e => setS(v => ({ ...v, name_en: e.target.value }))} />
        </div>
        <div>
          <label className="text-slate-500 text-[10px] block">Name (नेपाली)</label>
          <input className={svcInputCls} value={s.name_ne ?? ""}
            onChange={e => setS(v => ({ ...v, name_ne: e.target.value }))} />
        </div>
        <div>
          <label className="text-slate-500 text-[10px] block">Minutes</label>
          <input className={svcInputCls} type="number" value={s.duration_minutes}
            onChange={e => setS(v => ({ ...v, duration_minutes: e.target.value }))} />
        </div>
        <div>
          <label className="text-slate-500 text-[10px] block">Price</label>
          <input className={svcInputCls} type="number" value={s.price}
            onChange={e => setS(v => ({ ...v, price: e.target.value }))} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs text-slate-600 mr-auto">
          <input type="checkbox" checked={s.active}
            onChange={e => setS(v => ({ ...v, active: e.target.checked }))} />
          Show on booking page
        </label>
        <button onClick={() => onSave(s)} disabled={busy}
          className="flex items-center gap-1 text-xs font-semibold text-purple-700 bg-purple-500/10 border border-purple-500/30 px-3 py-1.5 rounded-lg hover:bg-purple-500/20 transition-all disabled:opacity-40">
          <Save size={13} /> Save
        </button>
        <button onClick={onDelete} disabled={busy} title="Delete" aria-label="Delete service"
          className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10 transition-all">
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  );
}
