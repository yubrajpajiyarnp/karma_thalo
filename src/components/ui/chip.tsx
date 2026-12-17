import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Pill, mono uppercase, 1.5px ink outline. Always carries a text label: colour is never the only signal.
export const chipVariants = cva(
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] border-outline px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.03em]",
  {
    variants: {
      tone: {
        neutral: "bg-surface text-text",
        success: "bg-success-bg text-success",
        warning: "bg-warning-bg text-warning",
        critical: "bg-critical text-on-critical",
        accent: "bg-accent text-on-accent",
        marigold: "bg-marigold text-on-marigold",
        tint: "bg-tint text-text",
        muted: "bg-line text-text",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export function Chip({ className, tone, ...props }: React.ComponentProps<"span"> & VariantProps<typeof chipVariants>) {
  return <span className={cn(chipVariants({ tone }), className)} {...props} />;
}

export const PROJECT_STATE = {
  on_track: { label: "On track", tone: "success" },
  at_risk: { label: "At risk", tone: "warning" },
  critical: { label: "Critical", tone: "critical" },
  on_hold: { label: "On hold", tone: "muted" },
  done: { label: "Done", tone: "neutral" },
} as const;

export const SEVERITY = {
  critical: { label: "Critical", tone: "critical" },
  high: { label: "High", tone: "accent" },
  medium: { label: "Medium", tone: "warning" },
  low: { label: "Low", tone: "success" },
} as const;

export const LEAD_STATUS = {
  not_satisfied: { label: "Not satisfied", tone: "critical" },
  satisfied: { label: "Satisfied", tone: "success" },
  willing: { label: "Willing", tone: "marigold" },
} as const;
