"use client";
import confetti from "canvas-confetti";

/** A little celebration when work is done. Skipped for people who prefer reduced motion. */
export function celebrate() {
  if (typeof window === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  void confetti({ particleCount: 90, spread: 70, origin: { y: 0.7 }, colors: ["#D9480F", "#FFC233", "#1B1F4B", "#0E6B5C"] });
}
