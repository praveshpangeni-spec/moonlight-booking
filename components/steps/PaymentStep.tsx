"use client";

import { useRef, useState } from "react";
import { format } from "date-fns";
import { Loader2, Copy, Check } from "lucide-react";
import { getTzAbbr, fmt12 } from "@/lib/timezone";
import { supabase } from "@/lib/supabase";
import { serviceName } from "@/lib/service-name";
import { addToCalendar } from "@/lib/calendar";
import toast from "react-hot-toast";
import type { BookingData, Lang } from "@/lib/booking-types";
import { usePublicBiz } from "@/lib/public-biz";

// Fallbacks (Moonlight's original values) when business_settings are empty
const FALLBACK = {
  esewa: "9849938289",
  paypal: "https://paypal.com/ncp/payment/VML8HKWNUAKD6",
  usd: 75,
  nprIntl: 11250,
};

type PayMethod = "esewa" | "paypal";

interface Props {
  booking: BookingData;
  back: () => void;
  lang: Lang;
  onSuccess: (bookingId: string) => void;
}

export default function PaymentStep({ booking, back, lang, onSuccess }: Props) {
  const { biz, settings, services } = usePublicBiz();
  // Use the explicit country field set from the dropdown in ClientInfoStep
  const isNepal = booking.country === "Nepal";

  // Per-business payment settings
  const esewaNumber = settings.esewa_id || FALLBACK.esewa;
  const paypalLink  = settings.paypal_link || FALLBACK.paypal;
  const usdAmount   = Number(settings.intl_usd_amount ?? FALLBACK.usd);
  const nprIntl     = Number(settings.intl_npr_amount ?? FALLBACK.nprIntl);
  const nprNepal    = booking.amount || 2500; // the selected service's price

  const [payMethod, setPayMethod] = useState<PayMethod>(isNepal ? "esewa" : "paypal");
  const [submitting, setSubmitting]   = useState(false);
  const [copiedEsewa, setCopiedEsewa] = useState(false);
  const [copiedPayPal, setCopiedPayPal] = useState(false);
  const [confirming, setConfirming]   = useState(false);

  const serviceEn = booking.service ? serviceName(services, booking.service) : "";
  const serviceLabel = booking.service ? serviceName(services, booking.service, lang) : "";
  // What has already been saved per person, so a retry after a failure never duplicates anyone
  const saved = useRef<{ clientId: string; client: boolean; booking: boolean }[]>([]);
  const displayTime = booking.localStartTime ?? booking.startTime ?? "";
  const tzAbbr      = booking.userTz ? getTzAbbr(booking.userTz) : "ET";

  // Family members booked alongside the primary — each pays the same per-person rate
  const headcount = 1 + (booking.familyMembers?.length || 0);

  // Amount shown / stored — depends on method and Nepal vs international (per person)
  const nprAmount = isNepal ? nprNepal : nprIntl;
  const perPersonAmount = payMethod === "paypal" ? usdAmount : nprAmount;
  const totalAmount = perPersonAmount * headcount;
  const displayAmount = payMethod === "paypal"
    ? `$${totalAmount.toLocaleString()} USD`
    : `NPR ${totalAmount.toLocaleString()}`;
  const storeAmount = perPersonAmount; // stored per-booking (one row per person)

  const t = {
    summary:        lang === "en" ? "Booking Summary"           : "बुकिङ सारांश",
    service:        lang === "en" ? "Service"                   : "सेवा",
    date:           lang === "en" ? "Date"                      : "मिति",
    time:           lang === "en" ? "Time"                      : "समय",
    duration:       lang === "en" ? "Duration"                  : "अवधि",
    amountLabel:    lang === "en" ? "Amount to Pay"             : "तिर्नु पर्ने रकम",
    chooseMethod:   lang === "en" ? "Choose Payment Method"     : "भुक्तानी विधि छान्नुहोस्",
    scanQr:         lang === "en" ? "Scan QR or send to number" : "QR स्क्यान वा नम्बरमा पठाउनुहोस्",
    sendPayPal:     lang === "en" ? "Send payment via PayPal"   : "PayPal मार्फत भुक्तानी पठाउनुहोस्",
    copied:         lang === "en" ? "Copied!"                   : "कपी भयो!",
    confirmPayment: lang === "en" ? "I've Made the Payment"     : "मैले भुक्तानी गरें",
    back:           lang === "en" ? "Back"                      : "पछाडि",
    submitting:     lang === "en" ? "Saving..."                 : "सुरक्षित गर्दै...",
    min:            lang === "en" ? "min"                       : "मि",
    confirmTitle:   lang === "en" ? "Confirm Payment"           : "भुक्तानी पुष्टि गर्नुहोस्",
    confirmMsg:     lang === "en"
      ? payMethod === "paypal"
          ? `Have you sent $${totalAmount.toLocaleString()} to PayPal (${paypalLink})?`
          : `Have you sent NPR ${totalAmount.toLocaleString()} to eSewa ${esewaNumber}?`
      : payMethod === "paypal"
          ? `के तपाईंले PayPal मार्फत $${totalAmount.toLocaleString()} पठाउनुभयो?`
          : `के तपाईंले eSewa ${esewaNumber} मा NPR ${totalAmount.toLocaleString()} पठाउनुभयो?`,
    yes:            lang === "en" ? "Yes, I've Paid"            : "हो, मैले तिरें",
    no:             lang === "en" ? "No, Go Back"               : "होइन, फर्कनुस्",
  };

  const copyEsewa = async () => {
    await navigator.clipboard.writeText(esewaNumber);
    setCopiedEsewa(true);
    toast.success(t.copied);
    setTimeout(() => setCopiedEsewa(false), 2000);
  };

  const copyPayPal = async () => {
    await navigator.clipboard.writeText(paypalLink);
    setCopiedPayPal(true);
    toast.success(t.copied);
    setTimeout(() => setCopiedPayPal(false), 2000);
  };

  const handleSubmit = async () => {
    if (submitting) return;
    setConfirming(false);
    setSubmitting(true);

    // Primary booker + each family member — same slot, own client + booking + calendar event.
    // A phone number never identifies a single person: every person gets their own client
    // row (no lookup/merge by phone), so a family can share one number freely.
    const people = [
      { name: booking.name, birthDate: booking.birthDate, birthTime: booking.birthTime, birthPlace: booking.birthPlace, gender: booking.gender },
      ...(booking.familyMembers || []),
    ];

    try {
      const dateStr = booking.dbDate ?? format(booking.date!, "yyyy-MM-dd");

      for (const [i, person] of people.entries()) {
        const progress = (saved.current[i] ??= { clientId: crypto.randomUUID(), client: false, booking: false });
        if (progress.booking) continue;
        const { clientId } = progress;
        const { error: insertError } = progress.client ? { error: null } : await supabase.from("clients").insert({
          id:               clientId,
          business_id:      biz.id,
          name:             person.name.trim(),
          phone:            booking.phone.trim(),
          birth_date:       person.birthDate,
          birth_time:       person.birthTime?.trim() || null,
          birth_place:      person.birthPlace.trim(),
          gender:           person.gender?.trim() || null,
          current_location: booking.currentLocation?.trim() || null,
          timezone: booking.clientTimezone?.trim() || null,
          source:           "web" as const,
        } as never);
        if (insertError) throw new Error(insertError.message);
        progress.client = true;

        const { error: bkError } = await supabase.from("bookings").insert({
          business_id:      biz.id,
          client_id:        clientId,
          service_type:     booking.service!,
          date:             dateStr,
          start_time:       booking.startTime!,
          duration_minutes: booking.durationMinutes,
          status:           "pending" as const,
          amount:           storeAmount,
          currency:         payMethod === "paypal" ? "USD" : "NPR",
          payment_status:   "unpaid" as const,
          payment_method:   payMethod,
          source:           "web" as const,
          client_notes:     booking.notes?.trim() || null,
        });
        if (bkError) throw new Error(bkError.message);
        progress.booking = true;

        // Block the owner's Google Calendar (fire-and-forget, one event per person)
        addToCalendar({
          name: person.name.trim(),
          date: dateStr,
          startTime: booking.startTime!,
          durationMinutes: booking.durationMinutes,
          service: serviceEn || undefined,
          notes: booking.notes?.trim() || undefined,
          paymentStatus: "unpaid",
          businessId: biz.id,
        });
      }
      onSuccess(saved.current[0].clientId);
    } catch (err: any) {
      console.error("Booking save error:", err);
      toast.error(
        lang === "en"
          ? "Your booking was not saved. Please try again, or message us on WhatsApp. Do not pay twice."
          : "तपाईंको बुकिङ सुरक्षित भएन। फेरि प्रयास गर्नुहोस् वा WhatsApp मा सम्पर्क गर्नुहोस्। दोहोर्याएर भुक्तानी नगर्नुहोस्।",
        { duration: 10000 },
      );
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="space-y-4">
        {/* Booking Summary */}
        <div className="cosmic-card p-5">
          <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3">
            {t.summary}
          </h3>
          <div className="space-y-2">
            {[
              { label: t.service,  value: serviceLabel },
              { label: t.date,     value: booking.date ? format(booking.date, "MMMM d, yyyy") : "" },
              { label: t.time,     value: displayTime ? `${fmt12(displayTime)} ${tzAbbr}` : "" },
              { label: t.duration, value: `${booking.durationMinutes} ${t.min}` },
            ].map(({ label, value }) => (
              <div key={label} className="flex justify-between text-sm">
                <span className="text-slate-500">{label}</span>
                <span className="text-slate-800">{value}</span>
              </div>
            ))}
          </div>
          {headcount > 1 && (
            <div className="flex justify-between text-sm mt-1">
              <span className="text-slate-500">{lang === "en" ? "People" : "व्यक्ति"}</span>
              <span className="text-slate-800">{headcount}</span>
            </div>
          )}
          <div className="mt-4 bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-3 text-center">
            <p className="text-slate-600 text-xs mb-1">{t.amountLabel}</p>
            <p className="text-amber-600 font-bold text-3xl">{displayAmount}</p>
            {headcount > 1 && (
              <p className="text-slate-500 text-xs mt-1">
                {headcount} × {payMethod === "paypal" ? `$${perPersonAmount}` : `NPR ${perPersonAmount.toLocaleString()}`}
              </p>
            )}
          </div>
        </div>

        {/* Payment Method — international customers get a choice */}
        {!isNepal && (
          <div className="cosmic-card p-5">
            <p className="text-slate-600 text-sm font-semibold mb-3">{t.chooseMethod}</p>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setPayMethod("paypal")}
                className={`p-4 rounded-xl border text-center transition-all ${
                  payMethod === "paypal"
                    ? "border-blue-500 bg-blue-500/10"
                    : "border-[#e4e7f2] hover:border-blue-500/40 hover:bg-slate-50"
                }`}
              >
                <p className={`font-bold text-sm ${payMethod === "paypal" ? "text-blue-300" : "text-slate-700"}`}>
                  PayPal
                </p>
                <p className={`font-bold text-xl mt-1 ${payMethod === "paypal" ? "text-blue-400" : "text-slate-600"}`}>
                  ${usdAmount} USD
                </p>
              </button>
              <button
                onClick={() => setPayMethod("esewa")}
                className={`p-4 rounded-xl border text-center transition-all ${
                  payMethod === "esewa"
                    ? "border-green-500 bg-green-500/10"
                    : "border-[#e4e7f2] hover:border-green-500/40 hover:bg-slate-50"
                }`}
              >
                <p className={`font-bold text-sm ${payMethod === "esewa" ? "text-green-300" : "text-slate-700"}`}>
                  eSewa
                </p>
                <p className={`font-bold text-xl mt-1 ${payMethod === "esewa" ? "text-green-700" : "text-slate-600"}`}>
                  NPR {nprAmount.toLocaleString()}
                </p>
              </button>
            </div>
          </div>
        )}

        {/* Payment Details */}
        <div className="cosmic-card p-5">
          {payMethod === "paypal" ? (
            /* ── PayPal ── */
            <>
              <p className="text-slate-700 text-sm text-center mb-4">{t.sendPayPal}</p>
              <div className="bg-[#f1f3fa] border border-[#e4e7f2] rounded-xl px-4 py-4 mb-4 text-center">
                <p className="text-slate-500 text-xs mb-2">PayPal.me link</p>
                <p className="text-blue-400 font-bold text-base break-all">{paypalLink}</p>
                <button onClick={copyPayPal} className="mt-3 flex items-center gap-2 text-slate-600 hover:text-slate-900 transition-colors text-xs mx-auto">
                  {copiedPayPal ? <Check size={14} className="text-green-700" /> : <Copy size={14} />}
                  {copiedPayPal ? t.copied : (lang === "en" ? "Copy link" : "लिङ्क कपी गर्नुहोस्")}
                </button>
              </div>
              <div className="bg-blue-500/5 border border-blue-500/20 rounded-xl px-4 py-3 mb-5 text-center">
                <p className="text-slate-600 text-xs">
                  {lang === "en"
                    ? `Send exactly $${usdAmount} USD · Add your name in the note`
                    : `ठ्याक्कै $${usdAmount} USD पठाउनुहोस् · नोटमा आफ्नो नाम लेख्नुहोस्`}
                </p>
              </div>
            </>
          ) : (
            /* ── eSewa ── */
            <>
              <p className="text-slate-700 text-sm text-center mb-4">{t.scanQr}</p>
              {settings.esewa_qr_url && (
                <div className="flex justify-center mb-4">
                  <div className="bg-white rounded-2xl p-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={settings.esewa_qr_url} alt="eSewa QR Code" width={200} height={200} className="rounded-xl" />
                  </div>
                </div>
              )}
              <div className="flex items-center gap-3 bg-[#f1f3fa] border border-[#e4e7f2] rounded-xl px-4 py-3 mb-5">
                <div className="flex items-center gap-2 flex-1">
                  <span className="text-green-700 font-bold text-sm">eSewa</span>
                  <span className="text-slate-900 font-bold text-xl tracking-wider">{esewaNumber}</span>
                </div>
                <button onClick={copyEsewa} className="text-slate-600 hover:text-slate-900 transition-colors p-1">
                  {copiedEsewa ? <Check size={20} className="text-green-700" /> : <Copy size={20} />}
                </button>
              </div>
            </>
          )}

          <div className="flex gap-3">
            <button onClick={back} className="btn-ghost flex-1" disabled={submitting}>
              {t.back}
            </button>
            <button onClick={() => setConfirming(true)} className="btn-gold flex-1" disabled={submitting}>
              {submitting ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 size={16} className="animate-spin" />
                  {t.submitting}
                </span>
              ) : t.confirmPayment}
            </button>
          </div>
        </div>
      </div>

      {/* Confirm modal */}
      {confirming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-6"
          style={{ background: "rgba(15,23,42,0.35)", backdropFilter: "blur(6px)" }}>
          <div className="cosmic-card p-6 w-full max-w-sm text-center">
            <div className="text-4xl mb-3">{payMethod === "paypal" ? "💳" : "💸"}</div>
            <h3 className="text-slate-900 font-bold text-lg mb-3">{t.confirmTitle}</h3>
            <p className="text-slate-600 text-sm mb-6">{t.confirmMsg}</p>
            <div className="flex gap-3">
              <button onClick={() => setConfirming(false)} className="btn-ghost flex-1">{t.no}</button>
              <button onClick={handleSubmit} className="btn-gold flex-1">{t.yes}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
