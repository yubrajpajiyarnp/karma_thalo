"use client";
import { useOptimistic, useTransition } from "react";
import { Hand } from "lucide-react";
import { giveKudos } from "../server/actions";

export function KudosButton({ id, initial }: { id: string; initial: number }) {
  const [pending, start] = useTransition();
  const [count, add] = useOptimistic(initial, (c: number) => c + 1);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          add(null);
          await giveKudos(id);
        })
      }
      className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border-2 border-outline bg-marigold px-3 py-1.5 text-sm font-semibold text-on-marigold shadow-hard-sm transition-transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
    >
      <Hand className="size-4" aria-hidden /> High five · {count}
    </button>
  );
}
