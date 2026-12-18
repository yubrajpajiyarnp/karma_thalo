/** Plain-language help for each severity level. Shared by server pages and client forms. */
export const SEV_HELP = {
  critical: "Clients can't use it, money or data at risk",
  high: "A main flow is broken, no workaround",
  medium: "Broken, but there's a workaround",
  low: "Cosmetic or rare",
} as const;
