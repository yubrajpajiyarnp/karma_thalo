export const IDEA_STATUSES = [
  { key: "new", label: "New", hint: "Just shared" },
  { key: "under_review", label: "Under review", hint: "Being talked through" },
  { key: "planned", label: "Planned", hint: "Turned into work" },
  { key: "shipped", label: "Shipped", hint: "Done and live" },
  { key: "parked", label: "Parked", hint: "Not now" },
] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number]["key"];
