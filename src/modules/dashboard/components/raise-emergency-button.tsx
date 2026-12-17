"use client";
import { Siren } from "lucide-react";

export const RAISE_EMERGENCY_EVENT = "kt:raise-emergency";

/** Opens the same Raise-emergency dialog as the top bar (TopBar listens for this event). */
export function RaiseEmergencyButton() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(RAISE_EMERGENCY_EVENT))}
      className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border-2 border-white bg-white px-4 py-2 text-sm font-semibold text-critical hover:bg-white/90"
    >
      <Siren className="size-4" /> Raise emergency
    </button>
  );
}
