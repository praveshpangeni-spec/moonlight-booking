// Maps a client's "current_location" (free text, usually "City, Country") to
// an IANA timezone + a Nepali label word, so WhatsApp confirmations can say
// "भारतीय समय अनुसार" / "नर्वे समय अनुसार" etc. instead of always Nepal time.
// Falls back to null (caller defaults to Nepal time) for unmapped countries.

interface LocTz { tz: string; labelNe: string }

const COUNTRY_TZ: Record<string, LocTz> = {
  "nepal": { tz: "Asia/Kathmandu", labelNe: "नेपाली" },
  "india": { tz: "Asia/Kolkata", labelNe: "भारतीय" },
  "united states": { tz: "America/New_York", labelNe: "अमेरिकी" },
  "usa": { tz: "America/New_York", labelNe: "अमेरिकी" },
  "canada": { tz: "America/Toronto", labelNe: "क्यानाडाली" },
  "united kingdom": { tz: "Europe/London", labelNe: "बेलायती" },
  "uk": { tz: "Europe/London", labelNe: "बेलायती" },
  "australia": { tz: "Australia/Sydney", labelNe: "अष्ट्रेलियाली" },
  "new zealand": { tz: "Pacific/Auckland", labelNe: "न्यूजिल्यान्डी" },
  "united arab emirates": { tz: "Asia/Dubai", labelNe: "युएई" },
  "uae": { tz: "Asia/Dubai", labelNe: "युएई" },
  "qatar": { tz: "Asia/Qatar", labelNe: "कतरी" },
  "saudi arabia": { tz: "Asia/Riyadh", labelNe: "साउदी" },
  "kuwait": { tz: "Asia/Kuwait", labelNe: "कुवेती" },
  "bahrain": { tz: "Asia/Bahrain", labelNe: "बहराइनी" },
  "oman": { tz: "Asia/Muscat", labelNe: "ओमानी" },
  "jordan": { tz: "Asia/Amman", labelNe: "जोर्डानी" },
  "lebanon": { tz: "Asia/Beirut", labelNe: "लेबनानी" },
  "israel": { tz: "Asia/Jerusalem", labelNe: "इजरायली" },
  "japan": { tz: "Asia/Tokyo", labelNe: "जापानी" },
  "south korea": { tz: "Asia/Seoul", labelNe: "कोरियाली" },
  "china": { tz: "Asia/Shanghai", labelNe: "चिनियाँ" },
  "hong kong": { tz: "Asia/Hong_Kong", labelNe: "हङकङ" },
  "taiwan": { tz: "Asia/Taipei", labelNe: "ताइवानी" },
  "singapore": { tz: "Asia/Singapore", labelNe: "सिंगापुरी" },
  "malaysia": { tz: "Asia/Kuala_Lumpur", labelNe: "मलेसियाली" },
  "thailand": { tz: "Asia/Bangkok", labelNe: "थाइल्यान्डी" },
  "philippines": { tz: "Asia/Manila", labelNe: "फिलिपिनो" },
  "indonesia": { tz: "Asia/Jakarta", labelNe: "इन्डोनेसियाली" },
  "vietnam": { tz: "Asia/Ho_Chi_Minh", labelNe: "भियतनामी" },
  "myanmar": { tz: "Asia/Yangon", labelNe: "म्यानमारी" },
  "bangladesh": { tz: "Asia/Dhaka", labelNe: "बंगलादेशी" },
  "bhutan": { tz: "Asia/Thimphu", labelNe: "भुटानी" },
  "pakistan": { tz: "Asia/Karachi", labelNe: "पाकिस्तानी" },
  "sri lanka": { tz: "Asia/Colombo", labelNe: "श्रीलंकाली" },
  "maldives": { tz: "Indian/Maldives", labelNe: "माल्दिभ्स" },
  "afghanistan": { tz: "Asia/Kabul", labelNe: "अफगान" },
  "turkey": { tz: "Europe/Istanbul", labelNe: "टर्किश" },
  "russia": { tz: "Europe/Moscow", labelNe: "रसियाली" },
  "germany": { tz: "Europe/Berlin", labelNe: "जर्मन" },
  "france": { tz: "Europe/Paris", labelNe: "फ्रान्सेली" },
  "italy": { tz: "Europe/Rome", labelNe: "इटालियन" },
  "spain": { tz: "Europe/Madrid", labelNe: "स्पेनिश" },
  "portugal": { tz: "Europe/Lisbon", labelNe: "पोर्चुगिज" },
  "netherlands": { tz: "Europe/Amsterdam", labelNe: "डच" },
  "belgium": { tz: "Europe/Brussels", labelNe: "बेल्जियम" },
  "switzerland": { tz: "Europe/Zurich", labelNe: "स्विस" },
  "austria": { tz: "Europe/Vienna", labelNe: "अस्ट्रियाली" },
  "sweden": { tz: "Europe/Stockholm", labelNe: "स्विडेनी" },
  "norway": { tz: "Europe/Oslo", labelNe: "नर्वे" },
  "denmark": { tz: "Europe/Copenhagen", labelNe: "डेनिस" },
  "finland": { tz: "Europe/Helsinki", labelNe: "फिनल्यान्डी" },
  "poland": { tz: "Europe/Warsaw", labelNe: "पोल्यान्ड" },
  "ireland": { tz: "Europe/Dublin", labelNe: "आइरिस" },
  "greece": { tz: "Europe/Athens", labelNe: "ग्रीक" },
  "hungary": { tz: "Europe/Budapest", labelNe: "हंगेरी" },
  "romania": { tz: "Europe/Bucharest", labelNe: "रोमानियाली" },
  "ukraine": { tz: "Europe/Kyiv", labelNe: "युक्रेनी" },
  "mexico": { tz: "America/Mexico_City", labelNe: "मेक्सिकन" },
  "brazil": { tz: "America/Sao_Paulo", labelNe: "ब्राजिलियन" },
  "nigeria": { tz: "Africa/Lagos", labelNe: "नाइजेरियाली" },
  "egypt": { tz: "Africa/Cairo", labelNe: "मिश्री" },
  "other": { tz: "Asia/Kathmandu", labelNe: "नेपाली" },
};

// "City, Country" or just "Country" → { tz, labelNe }, or null if unmapped
export function timezoneForLocation(location: string | null | undefined): LocTz | null {
  if (!location) return null;
  const parts = location.split(",").map(s => s.trim()).filter(Boolean);
  const country = (parts[parts.length - 1] || "").toLowerCase();
  return COUNTRY_TZ[country] || null;
}
