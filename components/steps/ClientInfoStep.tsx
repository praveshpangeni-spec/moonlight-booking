"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import type { BookingData, FamilyMember, Lang } from "@/lib/booking-types";
import BirthDatePicker from "@/components/BirthDatePicker";
import SearchableSelect from "@/components/SearchableSelect";
import { COUNTRIES, countryByName } from "@/lib/countries";
import { tzLabel, tzToTz, fmt12, getTzAbbr } from "@/lib/timezone";
import { usePublicBiz } from "@/lib/public-biz";
import { Plus, Trash2, Globe } from "lucide-react";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-slate-700 text-sm mb-1.5">{label}</label>
      {children}
    </div>
  );
}

function TimePicker({ value, onChange }: { value: string; onChange: (val: string) => void }) {
  const parseValue = (v: string) => {
    if (!v) return { hour: "", minute: "", period: "AM" };
    const [hStr, mStr] = v.split(":");
    const h = parseInt(hStr, 10);
    const period = h >= 12 ? "PM" : "AM";
    const hour12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
    return { hour: String(hour12), minute: mStr || "00", period };
  };

  const parsed = parseValue(value);
  const [hour, setHour] = useState(parsed.hour);
  const [minute, setMinute] = useState(parsed.minute);
  const [period, setPeriod] = useState(parsed.period);

  const emit = (h: string, m: string, p: string) => {
    let h24 = parseInt(h, 10);
    if (isNaN(h24)) return;
    if (p === "AM" && h24 === 12) h24 = 0;
    if (p === "PM" && h24 !== 12) h24 += 12;
    onChange(`${String(h24).padStart(2, "0")}:${m.padStart(2, "0")}`);
  };

  const handleHour = (val: string) => {
    const n = val.replace(/\D/g, "");
    if (n === "" || (parseInt(n) >= 1 && parseInt(n) <= 12)) {
      setHour(n);
      if (n) emit(n, minute, period);
    }
  };

  const handleMinute = (val: string) => {
    const n = val.replace(/\D/g, "");
    if (n === "" || (parseInt(n) >= 0 && parseInt(n) <= 59)) {
      setMinute(n);
      if (n !== "") emit(hour || "12", n.padStart(2, "0"), period);
    }
  };

  const handlePeriod = (p: string) => {
    setPeriod(p);
    emit(hour || "12", minute || "00", p);
  };

  return (
    <div className="flex items-center gap-2 bg-[#f1f3fa] border border-[#e4e7f2] rounded-xl px-3 py-2 focus-within:border-purple-500 transition-all">
      <input
        className="w-10 bg-transparent text-center text-slate-800 text-lg font-semibold outline-none"
        value={hour} onChange={(e) => handleHour(e.target.value)}
        placeholder="12" maxLength={2} inputMode="numeric"
      />
      <span className="text-slate-500 text-lg font-bold">:</span>
      <input
        className="w-10 bg-transparent text-center text-slate-800 text-lg font-semibold outline-none"
        value={minute} onChange={(e) => handleMinute(e.target.value)}
        onBlur={() => setMinute((m) => m ? m.padStart(2, "0") : "")}
        placeholder="00" maxLength={2} inputMode="numeric"
      />
      <div className="flex gap-1 ml-1">
        {["AM", "PM"].map((p) => (
          <button key={p} type="button" onClick={() => handlePeriod(p)}
            className={`px-2 py-1 rounded-lg text-xs font-bold transition-all ${
              period === p ? "bg-purple-600 text-white" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            {p}
          </button>
        ))}
      </div>
    </div>
  );
}

const EMPTY_MEMBER: FamilyMember = { name: "", birthDate: "", birthTime: "", birthPlace: "", gender: "" };

function FamilyMemberCard({
  member, index, lang, onChange, onRemove,
}: {
  member: FamilyMember;
  index: number;
  lang: Lang;
  onChange: (m: FamilyMember) => void;
  onRemove: () => void;
}) {
  const [birthDateLabel, setBirthDateLabel] = useState("");
  const t = {
    title:        lang === "en" ? `Family Member ${index + 1}` : `परिवारको सदस्य ${index + 1}`,
    name:         lang === "en" ? "Full Name *"                : "पूरा नाम *",
    namePh:       lang === "en" ? "Their name"                 : "नाम",
    birthDate:    lang === "en" ? "Birth Date *"                : "जन्म मिति *",
    birthTime:    lang === "en" ? "Birth Time (if known)"       : "जन्म समय (थाहा छ भने)",
    birthPlace:   lang === "en" ? "Birth Place *"               : "जन्म स्थान *",
    birthPlacePh: lang === "en" ? "City, District"               : "सहर, जिल्ला",
    gender:       lang === "en" ? "Gender"                       : "लिङ्ग",
    male:         lang === "en" ? "Male"                         : "पुरुष",
    female:       lang === "en" ? "Female"                       : "महिला",
    other:        lang === "en" ? "Other"                        : "अन्य",
    remove:       lang === "en" ? "Remove"                       : "हटाउनुहोस्",
  };

  return (
    <div className="border border-[#e4e7f2] rounded-xl p-4 space-y-3 bg-slate-50">
      <div className="flex items-center justify-between">
        <p className="text-purple-700 text-sm font-semibold">{t.title}</p>
        <button type="button" onClick={onRemove}
          className="flex items-center gap-1 text-red-600 hover:text-red-300 text-xs transition-all">
          <Trash2 size={13} /> {t.remove}
        </button>
      </div>

      <Field label={t.name}>
        <input className="input-cosmic" placeholder={t.namePh}
          value={member.name} onChange={(e) => onChange({ ...member, name: e.target.value })} />
      </Field>

      <Field label={t.birthDate}>
        <BirthDatePicker
          value={member.birthDate}
          lang={lang}
          onChange={(adDate, label) => { onChange({ ...member, birthDate: adDate }); setBirthDateLabel(label); }}
        />
        {birthDateLabel && <p className="text-purple-700 text-xs mt-1">✓ {birthDateLabel}</p>}
      </Field>

      <Field label={t.birthTime}>
        <TimePicker value={member.birthTime} onChange={(v) => onChange({ ...member, birthTime: v })} />
      </Field>

      <Field label={t.birthPlace}>
        <input className="input-cosmic" placeholder={t.birthPlacePh}
          value={member.birthPlace} onChange={(e) => onChange({ ...member, birthPlace: e.target.value })} />
      </Field>

      <Field label={t.gender}>
        <div className="flex gap-2">
          {[{ val: "male", label: t.male }, { val: "female", label: t.female }, { val: "other", label: t.other }].map(({ val, label }) => (
            <button key={val} type="button" onClick={() => onChange({ ...member, gender: val })}
              className={`flex-1 py-2 px-3 rounded-xl border text-sm transition-all ${
                member.gender === val
                  ? "border-purple-500 bg-purple-500/10 text-purple-700"
                  : "border-[#e4e7f2] text-slate-600 hover:border-[#d3d8ea]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </Field>
    </div>
  );
}

interface Props {
  booking: BookingData;
  update: (d: Partial<BookingData>) => void;
  next: () => void;
  back: () => void;
  lang: Lang;
}

export default function ClientInfoStep({ booking, update, next, back, lang }: Props) {
  const [name, setName] = useState(booking.name);
  const [countryCode, setCountryCode] = useState(() => {
    const p = booking.phone;
    if (p.startsWith("+")) {
      const m = p.match(/^(\+\d{1,4})/);
      return m ? m[1] : "+977";
    }
    return "+977";
  });
  const [phone, setPhone] = useState(() => {
    const p = booking.phone;
    if (p.startsWith("+")) {
      const m = p.match(/^(\+\d{1,4})(.*)/);
      return m ? m[2] : p;
    }
    return p;
  });
  const [birthDate, setBirthDate] = useState(booking.birthDate);
  const [birthDateLabel, setBirthDateLabel] = useState("");
  const [birthTime, setBirthTime] = useState(booking.birthTime);
  const [birthPlace, setBirthPlace] = useState(booking.birthPlace);
  const [gender, setGender] = useState(booking.gender);
  // Country IS the current location now (no city). Also drives payment routing.
  const [country, setCountry] = useState(booking.country || "Nepal");
  // Which of the country's timezones the client is in — only ever shown when
  // the country spans more than one.
  const [locationTz, setLocationTz] = useState(
    () => countryByName(booking.country || "Nepal")?.tz ?? "Asia/Kathmandu",
  );
  const [notes, setNotes] = useState(booking.notes);
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>(booking.familyMembers || []);

  const { biz } = usePublicBiz();

  const countryOptions = useMemo(
    () => COUNTRIES.map((c) => ({
      value: c.name,
      label: c.name,
      prefix: c.flag,
      keywords: c.code, // so "np"/"us" find Nepal / United States too
    })),
    [],
  );

  const countryZones = countryByName(country)?.zones ?? [];

  // Reset the zone whenever the country changes, so a leftover pick from a
  // previous country can't silently drive the preview.
  useEffect(() => {
    const c = countryByName(country);
    if (c) setLocationTz(c.tz);
  }, [country]);

  // The chosen slot rendered in the client's own timezone. `booking.dbDate` /
  // `booking.startTime` are stored in the business timezone.
  const sessionPreview = useMemo(() => {
    if (!booking.dbDate || !booking.startTime) return null;
    const tz = countryZones.length > 1 ? locationTz : countryByName(country)?.tz;
    if (!tz) return null;
    const { date, time } = tzToTz(booking.dbDate, booking.startTime, biz.timezone, tz);
    const localStr = `${format(new Date(date + "T12:00"), "EEE, MMM d")} · ${fmt12(time)} ${getTzAbbr(tz)}`;
    const bizStr = `${fmt12(booking.startTime)} ${getTzAbbr(biz.timezone)}`;
    return {
      local: `${lang === "en" ? "Your session" : "तपाईंको सत्र"}: ${localStr}`,
      note: lang === "en"
        ? `${tzLabel(tz)} — ${bizStr} for ${biz.name}`
        : `${tzLabel(tz)} — ${biz.name} को समय ${bizStr}`,
    };
  }, [booking.dbDate, booking.startTime, country, locationTz, countryZones.length, biz.timezone, biz.name, lang]);

  const t = {
    title:        lang === "en" ? "Your Details"                              : "तपाईंको विवरण",
    subtitle:     lang === "en" ? "We need your birth details for the reading"  : "पठनका लागि तपाईंको जन्म विवरण चाहिन्छ",
    name:         lang === "en" ? "Full Name *"                               : "पूरा नाम *",
    namePh:       lang === "en" ? "Your name"                                 : "तपाईंको नाम",
    phone:        lang === "en" ? "Phone Number (WhatsApp) *"                 : "फोन नम्बर (WhatsApp) *",
    codeLabel:    lang === "en" ? "Code"                                      : "कोड",
    codePh:       lang === "en" ? "+977"                                      : "+977",
    phonePh:      lang === "en" ? "Phone number"                              : "फोन नम्बर",
    birthDate:    lang === "en" ? "Birth Date *"                              : "जन्म मिति *",
    birthTime:    lang === "en" ? "Birth Time (if known)"                     : "जन्म समय (थाहा छ भने)",
    birthPlace:   lang === "en" ? "Birth Place *"                             : "जन्म स्थान *",
    birthPlacePh: lang === "en" ? "City, District"                            : "सहर, जिल्ला",
    curLocLabel:  lang === "en" ? "Current Location (Country) *"              : "हालको देश *",
    countryPh:    lang === "en" ? "Select country"                            : "देश छान्नुहोस्",
    countrySearchPh: lang === "en" ? "Type a country name..."                 : "देशको नाम लेख्नुहोस्...",
    noCountry:    lang === "en" ? "No matches"                                : "कुनै मिल्दैन",
    zoneLabel:    lang === "en" ? "Which timezone are you in?"                : "तपाईं कुन समय क्षेत्रमा हुनुहुन्छ?",
    tzSearchPh:   lang === "en" ? "Type a city or zone..."                    : "सहर वा क्षेत्र लेख्नुहोस्...",
    gender:       lang === "en" ? "Gender"                                    : "लिङ्ग",
    male:         lang === "en" ? "Male"                                      : "पुरुष",
    female:       lang === "en" ? "Female"                                    : "महिला",
    other:        lang === "en" ? "Other"                                     : "अन्य",
    notes:        lang === "en" ? "Any specific questions? (optional)"        : "कुनै विशेष प्रश्न? (वैकल्पिक)",
    notesPh:      lang === "en" ? "Tell us what you'd like to focus on..."    : "के बारेमा जान्न चाहनुहुन्छ...",
    addFamily:    lang === "en" ? "Add a Family Member"                       : "परिवारको सदस्य थप्नुहोस्",
    familyHint:   lang === "en" ? "Booking for the whole family? Add each person below."
                                : "परिवार सबैको लागि बुकिङ गर्दै हुनुहुन्छ? तल हरेक सदस्य थप्नुहोस्।",
    back:         lang === "en" ? "Back"                                      : "पछाडि",
    continue:     lang === "en" ? "Continue to Payment"                       : "भुक्तानीतर्फ",
  };

  const validate = () => {
    if (!name.trim())
      return lang === "en" ? "Please enter your name" : "नाम लेख्नुहोस्";
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 6)
      return lang === "en" ? "Please enter a valid phone number" : "सही फोन नम्बर राख्नुहोस्";
    if (!countryCode.trim().startsWith("+"))
      return lang === "en" ? "Country code must start with +" : "कोड + बाट सुरु हुनु पर्छ";
    if (!birthDate)
      return lang === "en" ? "Please select your birth date" : "जन्म मिति छान्नुहोस्";
    if (!birthPlace.trim())
      return lang === "en" ? "Enter your birth place" : "जन्म स्थान लेख्नुहोस्";
    if (!country.trim())
      return lang === "en" ? "Select your current country" : "हालको देश छान्नुहोस्";
    for (let i = 0; i < familyMembers.length; i++) {
      const m = familyMembers[i];
      const who = lang === "en" ? `Family member ${i + 1}` : `परिवारको सदस्य ${i + 1}`;
      if (!m.name.trim()) return lang === "en" ? `${who}: enter a name` : `${who}: नाम लेख्नुहोस्`;
      if (!m.birthDate) return lang === "en" ? `${who}: select a birth date` : `${who}: जन्म मिति छान्नुहोस्`;
      if (!m.birthPlace.trim()) return lang === "en" ? `${who}: enter a birth place` : `${who}: जन्म स्थान लेख्नुहोस्`;
    }
    return null;
  };

  const handlePhone = (val: string) => {
    const cleaned = val.replace(/[^\d\s\-]/g, "").slice(0, 20);
    setPhone(cleaned);
  };

  const handleCountryCode = (val: string) => {
    let cleaned = val.replace(/[^\d+]/g, "");
    if (cleaned && !cleaned.startsWith("+")) cleaned = "+" + cleaned;
    setCountryCode(cleaned.slice(0, 6));
  };

  const handleNext = () => {
    const err = validate();
    if (err) { alert(err); return; }
    const digits = phone.replace(/\D/g, "");
    const code = countryCode.trim();
    update({
      name,
      phone: `${code}${digits}`,
      birthDate,
      birthTime,
      birthPlace,
      gender,
      currentLocation: country,
      // the zone actually shown in the session preview — the chosen sub-zone for
      // multi-zone countries, otherwise the country's own zone
      clientTimezone: (countryZones.length > 1 ? locationTz : countryByName(country)?.tz) || "",
      country,
      notes,
      familyMembers,
    });
    next();
  };

  const addFamilyMember = () => setFamilyMembers((prev) => [...prev, { ...EMPTY_MEMBER }]);
  const updateFamilyMember = (i: number, m: FamilyMember) =>
    setFamilyMembers((prev) => prev.map((existing, idx) => (idx === i ? m : existing)));
  const removeFamilyMember = (i: number) =>
    setFamilyMembers((prev) => prev.filter((_, idx) => idx !== i));

  const digits = phone.replace(/\D/g, "");

  return (
    <div className="cosmic-card p-6">
      <h2 className="text-xl font-semibold text-slate-900 mb-1">{t.title}</h2>
      <p className="text-slate-600 text-sm mb-6">{t.subtitle}</p>

      <div className="space-y-4">
        <Field label={t.name}>
          <input
            className="input-cosmic"
            placeholder={t.namePh}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>

        <Field label={t.phone}>
          <div className="flex gap-2">
            <div className="shrink-0 w-24">
              <input
                className="input-cosmic w-full text-center font-mono tracking-wider"
                placeholder={t.codePh}
                value={countryCode}
                onChange={(e) => handleCountryCode(e.target.value)}
                inputMode="tel"
                maxLength={6}
              />
            </div>
            <div className="relative flex-1">
              <input
                className="input-cosmic pr-8 w-full"
                type="tel"
                placeholder={t.phonePh}
                value={phone}
                onChange={(e) => handlePhone(e.target.value)}
                inputMode="numeric"
              />
              {digits.length >= 6 && (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-green-700 text-sm">✓</span>
              )}
            </div>
          </div>
          {digits && <p className="text-slate-500 text-xs mt-1">{countryCode}{digits}</p>}
        </Field>

        <Field label={t.birthDate}>
          <BirthDatePicker
            value={birthDate}
            onChange={(adDate, label) => { setBirthDate(adDate); setBirthDateLabel(label); }}
            lang={lang}
          />
          {birthDateLabel && <p className="text-purple-700 text-xs mt-1">✓ {birthDateLabel}</p>}
        </Field>

        <Field label={t.birthTime}>
          <TimePicker value={birthTime} onChange={setBirthTime} />
        </Field>

        <Field label={t.birthPlace}>
          <input
            className="input-cosmic"
            placeholder={t.birthPlacePh}
            value={birthPlace}
            onChange={(e) => setBirthPlace(e.target.value)}
          />
        </Field>

        {/* Current Location: country only, searchable */}
        <Field label={t.curLocLabel}>
          <SearchableSelect
            value={country}
            onChange={setCountry}
            options={countryOptions}
            placeholder={t.countryPh}
            searchPlaceholder={t.countrySearchPh}
            emptyText={t.noCountry}
          />

          {/* Some countries span several timezones — let them narrow it down
              so the session-time preview below is actually right. */}
          {countryZones.length > 1 && (
            <div className="mt-2">
              <p className="text-slate-500 text-xs mb-1">{t.zoneLabel}</p>
              <SearchableSelect
                value={locationTz}
                onChange={setLocationTz}
                options={countryZones.map((z) => ({
                  value: z, label: tzLabel(z), keywords: z.replace(/[/_]/g, " "),
                }))}
                searchPlaceholder={t.tzSearchPh}
                emptyText={t.noCountry}
              />
            </div>
          )}

          {/* Booking time preview in the client's own timezone */}
          {sessionPreview && (
            <div className="mt-2 flex items-start gap-2 rounded-xl border border-purple-500/30 bg-purple-500/10 px-3 py-2">
              <Globe size={13} className="text-purple-700 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-purple-700 text-sm font-medium">{sessionPreview.local}</p>
                <p className="text-slate-500 text-xs">{sessionPreview.note}</p>
              </div>
            </div>
          )}
        </Field>

        <Field label={t.gender}>
          <div className="flex gap-2">
            {[{ val: "male", label: t.male }, { val: "female", label: t.female }, { val: "other", label: t.other }].map(({ val, label }) => (
              <button key={val} onClick={() => setGender(val)}
                className={`flex-1 py-2 px-3 rounded-xl border text-sm transition-all ${
                  gender === val
                    ? "border-purple-500 bg-purple-500/10 text-purple-700"
                    : "border-[#e4e7f2] text-slate-600 hover:border-[#d3d8ea]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </Field>

        <Field label={t.notes}>
          <textarea
            className="input-cosmic resize-none"
            rows={3}
            placeholder={t.notesPh}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>

        {/* Family members — same session, own birth details. "Add" stays last. */}
        {familyMembers.length > 0 && (
          <div className="space-y-3 pt-2 border-t border-[#e4e7f2]">
            {familyMembers.map((m, i) => (
              <FamilyMemberCard
                key={i}
                member={m}
                index={i}
                lang={lang}
                onChange={(updated) => updateFamilyMember(i, updated)}
                onRemove={() => removeFamilyMember(i)}
              />
            ))}
          </div>
        )}

        <div>
          {familyMembers.length === 0 && (
            <p className="text-slate-500 text-xs mb-2">{t.familyHint}</p>
          )}
          <button type="button" onClick={addFamilyMember}
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl border border-dashed border-[#d3d8ea] text-purple-700 text-sm font-medium hover:border-purple-500/50 hover:bg-purple-500/5 transition-all">
            <Plus size={15} /> {t.addFamily}
          </button>
        </div>
      </div>

      <div className="flex gap-3 mt-6">
        <button onClick={back} className="btn-ghost flex-1">{t.back}</button>
        <button onClick={handleNext} className="btn-gold flex-[2] px-3 whitespace-nowrap">{t.continue} →</button>
      </div>
    </div>
  );
}
