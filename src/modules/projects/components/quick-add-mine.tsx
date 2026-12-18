"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormMessage, Input } from "@/components/ui/primitives";
import { createTask } from "../server/actions";

/** Personal task (no project), assigned to me. Also opened by the "C" shortcut via ?new=1. */
export function QuickAddMine() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="card flex flex-wrap items-center gap-2 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        start(async () => {
          const r = await createTask({ projectId: null, title, dueAt: due ? due + "T17:00" : null });
          if (!r.ok) return setError(r.error);
          setTitle("");
          setDue("");
          router.refresh();
        });
      }}
    >
      <Input id="quick-add" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task for yourself…" aria-label="New task" className="min-w-48 flex-1" />
      <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" className="w-40" />
      <Button type="submit" disabled={pending}>
        <Plus /> Add
      </Button>
      <FormMessage error={error} />
    </form>
  );
}
