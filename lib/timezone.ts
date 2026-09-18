import { ALL_TIMEZONES } from './timezones-data';

export { ALL_TIMEZONES };

export const TORONTO_TZ = 'America/Toronto';

export const COMMON_TIMEZONES = [
  { value: 'America/Toronto',   label: 'Toronto / New York (ET)' },
  { value: 'America/Chicago',   label: 'Chicago / Mexico City (CT)' },
  { value: 'America/Denver',    label: 'Denver (MT)' },
  { value: 'America/Vancouver', label: 'Vancouver / Los Angeles (PT)' },
  { value: 'America/Halifax',   label: 'Halifax (AT)' },
  { value: 'America/St_Johns',  label: "St. John's (NT)" },
  { value: 'America/Sao_Paulo', label: 'São Paulo (BRT)' },
  { value: 'UTC',               label: 'UTC' },
  { value: 'Europe/London',     label: 'London (GMT/BST)' },
  { value: 'Europe/Paris',      label: 'Paris / Berlin (CET)' },
  { value: 'Europe/Istanbul',   label: 'Istanbul (TRT)' },
  { value: 'Europe/Moscow',     label: 'Moscow (MSK)' },
  { value: 'Asia/Dubai',        label: 'Dubai (GST)' },
  { value: 'Asia/Kolkata',      label: 'India (IST)' },
  { value: 'Asia/Kathmandu',    label: 'Nepal (NPT)' },
  { value: 'Asia/Dhaka',        label: 'Dhaka (BST)' },
  { value: 'Asia/Bangkok',      label: 'Bangkok (ICT)' },
  { value: 'Asia/Singapore',    label: 'Singapore (SGT)' },
  { value: 'Asia/Shanghai',     label: 'China (CST)' },
  { value: 'Asia/Tokyo',        label: 'Tokyo (JST)' },
  { value: 'Asia/Seoul',        label: 'Seoul (KST)' },
  { value: 'Australia/Perth',   label: 'Perth (AWST)' },
  { value: 'Australia/Sydney',  label: 'Sydney / Melbourne (AEST/AEDT)' },
  { value: 'Pacific/Auckland',  label: 'Auckland (NZST/NZDT)' },
];

// Cache formatters — Intl.DateTimeFormat is expensive to construct; reuse by TZ key.
const _fmtCache = new Map<string, Intl.DateTimeFormat>();
function _fmt(tz: string): Intl.DateTimeFormat {
  let f = _fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false,
    });
    _fmtCache.set(tz, f);
  }
  return f;
}

// Normalize to HH:MM — Supabase time columns return HH:MM:SS which
// produces an invalid ISO string ("T10:00:00:00Z") and crashes formatToParts.
function normalizeTime(t: string): string {
  return t.length > 5 ? t.slice(0, 5) : t;
}

// Convert a naive date+time string in `fromTz` to a UTC Date object.
// Algorithm: treat dateStr+timeStr as UTC to get a naive epoch, then measure
// how far off that is from the tz's actual local representation, and correct.
function tzToUtcDate(dateStr: string, timeStr: string, fromTz: string): Date {
  const naiveUtc = new Date(`${dateStr}T${normalizeTime(timeStr)}:00Z`);
  const parts = _fmt(fromTz).formatToParts(naiveUtc);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '0';
  let h = parseInt(get('hour'));
  if (h === 24) h = 0;
  const localAsUtc = new Date(Date.UTC(
    parseInt(get('year')), parseInt(get('month')) - 1, parseInt(get('day')), h, parseInt(get('minute')), 0,
  ));
  return new Date(naiveUtc.getTime() + (naiveUtc.getTime() - localAsUtc.getTime()));
}

// Convert a UTC Date to { date: 'yyyy-MM-dd', time: 'HH:mm' } in a target timezone.
export function utcToTz(utcDate: Date, tz: string): { date: string; time: string } {
  const parts = _fmt(tz).formatToParts(utcDate);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '00';
  let hour = get('hour');
  if (hour === '24') hour = '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${hour}:${get('minute')}`,
  };
}

// Convert a date+time from one timezone to another (multi-tenant: each
// business stores times in its own timezone).
export function tzToTz(dateStr: string, timeStr: string, fromTz: string, toTz: string) {
  return utcToTz(tzToUtcDate(dateStr, timeStr, fromTz), toTz);
}

// Convert Toronto-stored date+time to another timezone.
export function torontoToTz(dateStr: string, timeStr: string, targetTz: string) {
  return tzToTz(dateStr, timeStr, TORONTO_TZ, targetTz);
}

// Convert date+time in any timezone to Toronto storage format.
export function tzToToronto(dateStr: string, timeStr: string, fromTz: string) {
  return tzToTz(dateStr, timeStr, fromTz, TORONTO_TZ);
}

// Some runtimes still report deprecated IANA aliases from
// Intl.resolvedOptions().timeZone (Windows/ICU commonly says "Asia/Katmandu",
// "Europe/Kiev", ...). ALL_TIMEZONES holds the modern names, so a detected
// alias would fail to match any option in a picker — normalize it first.
const TZ_ALIASES: Record<string, string> = {
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Asia/Dacca': 'Asia/Dhaka',
  'Asia/Thimbu': 'Asia/Thimphu',
  'Asia/Macao': 'Asia/Macau',
  'Asia/Ashkhabad': 'Asia/Ashgabat',
  'Asia/Ulan_Bator': 'Asia/Ulaanbaatar',
  'Europe/Kiev': 'Europe/Kyiv',
  'Europe/Uzhgorod': 'Europe/Kyiv',
  'Europe/Zaporozhye': 'Europe/Kyiv',
  'Africa/Asmera': 'Africa/Asmara',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Godthab': 'America/Nuuk',
  'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Louisville': 'America/Kentucky/Louisville',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Pacific/Truk': 'Pacific/Chuuk',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Samoa': 'Pacific/Pago_Pago',
};

export function normalizeTz(tz: string): string {
  return TZ_ALIASES[tz] ?? tz;
}

// Current UTC offset for a zone, as "+05:45" / "-04:00".
export function tzOffset(tz: string): string {
  try {
    const now = new Date();
    const parts = _fmt(tz).formatToParts(now);
    const get = (type: string) => parts.find(p => p.type === type)?.value ?? '0';
    let h = parseInt(get('hour'));
    if (h === 24) h = 0;
    const asUtc = Date.UTC(
      parseInt(get('year')), parseInt(get('month')) - 1, parseInt(get('day')), h, parseInt(get('minute')), 0,
    );
    // Minutes the zone is ahead of UTC. Compare against `now` truncated to the
    // minute, because `asUtc` is rebuilt from hour/minute only — leaving the
    // seconds in would skew the difference and render e.g. "UTC-04:01".
    const nowMinutes = Math.floor(now.getTime() / 60000) * 60000;
    const mins = Math.round((asUtc - nowMinutes) / 60000);
    const sign = mins < 0 ? '-' : '+';
    const abs = Math.abs(mins);
    return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  } catch { return ''; }
}

// "Kathmandu (UTC+05:45)" — the city half of the IANA id plus its offset,
// which is what people actually scan for in a long timezone list.
export function tzLabel(tz: string): string {
  const canonical = normalizeTz(tz);
  const city = canonical.split('/').slice(1).join(' / ').replace(/_/g, ' ') || canonical;
  const off = tzOffset(tz);
  return off ? `${city} (UTC${off})` : city;
}

// Every IANA zone, grouped by region for a navigable <optgroup> list.
export function timezonesByRegion(): { region: string; zones: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const z of ALL_TIMEZONES) {
    const region = z.split('/')[0];
    if (!groups.has(region)) groups.set(region, []);
    groups.get(region)!.push(z);
  }
  return [...groups.entries()]
    .map(([region, zones]) => ({ region, zones: zones.sort((a, b) => tzLabel(a).localeCompare(tzLabel(b))) }))
    .sort((a, b) => a.region.localeCompare(b.region));
}

// Short timezone abbreviation for display (e.g. "EDT", "AEST").
// A handful of zones ICU has no conventional short code for, so
// timeZoneName:'short' falls back to a bare "GMT+5:45" — less recognizable
// to users than the name they actually use day to day.
const TZ_ABBR_OVERRIDE: Record<string, string> = {
  'Asia/Kathmandu': 'NPT',
  'Asia/Tokyo': 'JST',
  'Asia/Seoul': 'KST',
  'Asia/Kolkata': 'IST',
  'Asia/Singapore': 'SGT',
  'Asia/Hong_Kong': 'HKT',
  'Asia/Dubai': 'GST',
};

export function getTzAbbr(tz: string): string {
  if (TZ_ABBR_OVERRIDE[tz]) return TZ_ABBR_OVERRIDE[tz];
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' })
      .formatToParts(new Date())
      .find(p => p.type === 'timeZoneName')?.value ?? tz;
  } catch { return tz; }
}

// 'yyyy-MM-dd' for today in a given timezone.
export function todayIn(tz: string): string {
  return utcToTz(new Date(), tz).date;
}

// 'yyyy-MM-dd' for tomorrow in a given timezone.
export function tomorrowIn(tz: string): string {
  const { date } = utcToTz(new Date(), tz);
  const [y, m, d] = date.split('-').map(Number);
  return utcToTz(new Date(Date.UTC(y, m - 1, d + 1)), tz).date;
}

// Current 'HH:mm' in a given timezone.
export function currentTimeIn(tz: string): string {
  return utcToTz(new Date(), tz).time;
}

// Format 'HH:mm' or 'HH:mm:ss' → '2:30 PM' style.
export function fmt12(t: string): string {
  const [h, m] = t.split(':').map(Number);
  return `${h > 12 ? h - 12 : h === 0 ? 12 : h}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
