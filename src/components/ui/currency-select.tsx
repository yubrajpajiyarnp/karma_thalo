import { CURRENCIES } from "@/lib/currency";
import { Select } from "./primitives";

const SHORT = { NPR: "Rs · NPR", INR: "₹ · INR", USD: "$ · USD" } as const;

/** A compact currency picker that sits in front of an amount field. */
export function CurrencySelect(props: Omit<React.ComponentProps<typeof Select>, "children">) {
  return (
    <Select aria-label="Currency" {...props} className={`w-[7.5rem] shrink-0 ${props.className ?? ""}`}>
      {CURRENCIES.map((c) => (
        <option key={c.code} value={c.code} title={c.label}>
          {SHORT[c.code]}
        </option>
      ))}
    </Select>
  );
}
