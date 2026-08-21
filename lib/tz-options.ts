import { COUNTRIES } from "./countries";
import { ALL_TIMEZONES, tzLabel, tzOffset, getTzAbbr } from "./timezone";

export interface TzOption {
  value: string;
  label: string;
  hint: string;
  keywords: string;
}

// Which countries sit in a given zone — folded into the search text so people
// can type a country ("nepal", "canada") as well as a city ("kathmandu").
function countriesByZone(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const c of COUNTRIES) {
    for (const z of c.zones ?? [c.tz]) {
      if (!map.has(z)) map.set(z, []);
      map.get(z)!.push(c.name);
    }
  }
  return map;
}

// Every IANA zone as a searchable option. `pinned` entries (business timezone,
// common shortcuts) keep their own labels and stay at the top of the list.
export function buildTzOptions(pinned: { value: string; label: string }[] = []): TzOption[] {
  const byZone = countriesByZone();
  const seen = new Set<string>();
  const out: TzOption[] = [];

  const push = (value: string, label: string) => {
    if (seen.has(value)) return;
    seen.add(value);
    out.push({
      value,
      label,
      hint: getTzAbbr(value),
      // the IANA id itself is searchable too, with separators flattened so
      // "new york" matches America/New_York
      keywords: `${value.replace(/[/_]/g, " ")} ${(byZone.get(value) ?? []).join(" ")} ${tzOffset(value)}`,
    });
  };

  for (const p of pinned) push(p.value, p.label);
  for (const z of ALL_TIMEZONES) push(z, tzLabel(z));
  return out;
}
