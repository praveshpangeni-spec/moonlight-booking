import { SERVICE_LABELS } from "@/lib/database.types";
import type { Service } from "@/lib/business";

// Display name for a booking's service_type: the business's own service first,
// then the original built-in labels, then a readable form of the key (the
// service may have been deleted while old bookings still reference it).
export function serviceName(services: Service[], key: string, lang: "en" | "ne" = "en"): string {
  const row = services.find(s => s.key === key);
  if (row) return lang === "ne" ? row.name_ne || row.name_en : row.name_en;
  const builtIn = (SERVICE_LABELS as Record<string, { en: string; ne: string }>)[key];
  if (builtIn) return builtIn[lang];
  const text = key.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
