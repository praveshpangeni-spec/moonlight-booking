// Currencies supported across the platform for booking amounts.
export const CURRENCIES = [
  { code: "NPR", label: "NPR" },
  { code: "USD", label: "USD" },
  { code: "CAD", label: "CAD" },
];

const SYMBOLS: Record<string, string> = { USD: "$", CAD: "CA$" };

// 2500 + "NPR" -> "NPR 2,500" · 75 + "USD" -> "$75" · 60 + "CAD" -> "CA$60"
export function formatMoney(amount: number, currency?: string | null): string {
  const cur = (currency || "NPR").toUpperCase();
  const n = Number(amount) || 0;
  const symbol = SYMBOLS[cur];
  return symbol ? `${symbol}${n.toLocaleString()}` : `NPR ${n.toLocaleString()}`;
}
