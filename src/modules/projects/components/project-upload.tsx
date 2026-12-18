"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { uploadAttachment } from "../server/actions";

export function ProjectUpload({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-3">
      {error && <span className="text-sm text-critical-text">{error}</span>}
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border-2 border-outline bg-accent px-4 py-2 text-sm font-semibold text-on-accent shadow-hard-sm">
        <Upload className="size-4" /> {pending ? "Uploading…" : "Upload"}
        <input
          type="file"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const fd = new FormData();
            fd.set("file", f);
            fd.set("entityType", "project");
            fd.set("entityId", projectId);
            start(async () => {
              const r = await uploadAttachment(fd);
              setError(r.ok ? null : r.error);
              router.refresh();
            });
          }}
        />
      </label>
    </div>
  );
}
