import { describe, expect, it } from "vitest";
import { asCurrency, formatMoney, totalsByCurrency } from "./currency";

describe("formatMoney", () => {
  it("shows rupees the South Asian way, dollars the US way", () => {
    expect(formatMoney(253_400_00, "NPR")).toBe("Rs\u00a02,53,400");
    expect(formatMoney(253_400_00, "NPR", true)).toBe("Rs\u00a02.5L");
    expect(formatMoney(150_000_00, "INR")).toBe("₹1,50,000");
    expect(formatMoney(152_500_00, "USD", true)).toBe("$152.5K");
    expect(formatMoney(0, "USD", true)).toBe("$0");
  });
  it("defaults to Nepali rupees", () => {
    expect(formatMoney(1_000_00)).toBe("Rs\u00a01,000");
    expect(asCurrency("EUR")).toBe("NPR");
    expect(asCurrency("USD")).toBe("USD");
  });
});

describe("totalsByCurrency", () => {
  it("never adds rupees and dollars together; the workspace currency comes first", () => {
    const rows = [
      { valueCents: 100, currency: "USD" },
      { valueCents: 500, currency: "NPR" },
      { valueCents: null, currency: "INR" },
      { valueCents: 200, currency: "NPR" },
    ];
    expect(totalsByCurrency(rows, "NPR")).toEqual([
      { currency: "NPR", cents: 700 },
      { currency: "USD", cents: 100 },
    ]);
    expect(totalsByCurrency([], "NPR")).toEqual([{ currency: "NPR", cents: 0 }]);
  });
});
