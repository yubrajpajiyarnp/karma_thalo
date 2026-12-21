/** Currencies a project value can be in. Nepal first: it's the default for new workspaces and projects. */
export const CURRENCIES = [
  { code: "NPR", label: "Nepali rupee (Rs)" },
  { code: "INR", label: "Indian rupee (₹)" },
  { code: "USD", label: "US dollar ($)" },
] as const;

export type Currency = (typeof CURRENCIES)[number]["code"];
export const DEFAULT_CURRENCY: Currency = "NPR";
export const CURRENCY_CODES = CURRENCIES.map((c) => c.code) as [Currency, ...Currency[]];

export function asCurrency(code: string | null | undefined): Currency {
  return (CURRENCY_CODES as string[]).includes(code ?? "") ? (code as Currency) : DEFAULT_CURRENCY;
}

/** Rupees group the South Asian way (Rs 2,53,400; short: Rs 25.3L); dollars the US way. */
export function formatMoney(cents: number, currency: string = DEFAULT_CURRENCY, compact = false) {
  const rupees = currency === "NPR" || currency === "INR";
  return new Intl.NumberFormat(rupees ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 0,
    maximumFractionDigits: compact ? 1 : 0,
    notation: compact ? "compact" : "standard",
  }).format(cents / 100);
}

/**
 * Adds up project values per currency (rupees and dollars are never mixed): the workspace's own
 * currency first, then any others.
 */
export function totalsByCurrency(rows: { valueCents: number | null; currency: string }[], main: string) {
  const sums = new Map<string, number>([[main, 0]]);
  for (const r of rows) if (r.valueCents != null) sums.set(r.currency, (sums.get(r.currency) ?? 0) + r.valueCents);
  return [...sums].map(([currency, cents]) => ({ currency, cents })).filter((t, i) => i === 0 || t.cents > 0);
}
