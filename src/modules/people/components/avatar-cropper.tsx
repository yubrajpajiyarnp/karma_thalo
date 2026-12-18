"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { Camera } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { FormMessage, Label } from "@/components/ui/primitives";
import { uploadAvatar } from "../server/actions";

const SIZE = 256;

/** Pick a photo, zoom and move it inside a circle, upload the cropped square (server resizes). */
export function AvatarCropper({ name, current }: { name: string; current: string | null }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [x, setX] = useState(0);
  const [y, setY] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(current);
  const [pending, start] = useTransition();
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!img || !canvas.current) return;
    const ctx = canvas.current.getContext("2d")!;
    const base = Math.max(SIZE / img.width, SIZE / img.height) * zoom;
    const w = img.width * base;
    const h = img.height * base;
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.drawImage(img, (SIZE - w) / 2 + (x / 100) * w, (SIZE - h) / 2 + (y / 100) * h, w, h);
  }, [img, zoom, x, y]);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) return setError("Photo is larger than 10 MB.");
    const url = URL.createObjectURL(f);
    const i = new Image();
    i.onload = () => {
      setImg(i);
      setZoom(1);
      setX(0);
      setY(0);
      setError(null);
    };
    i.src = url;
  }

  function save() {
    canvas.current?.toBlob(
      (blob) => {
        if (!blob) return;
        const fd = new FormData();
        fd.set("file", new File([blob], "avatar.png", { type: "image/png" }));
        start(async () => {
          const res = await uploadAvatar(fd);
          if (!res.ok) return setError(res.error);
          setSaved(res.data ?? null);
          setImg(null);
        });
      },
      "image/png",
      0.92,
    );
  }

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      {img ? (
        <canvas ref={canvas} width={SIZE} height={SIZE} className="size-40 shrink-0 rounded-full border-2 border-outline" aria-label="Photo preview" />
      ) : (
        <Avatar name={name} src={saved} size="xl" className="[&>*]:!size-40" />
      )}
      <div className="flex flex-1 flex-col gap-3">
        <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border-2 border-outline bg-surface px-4 py-2 text-sm font-semibold shadow-hard-sm">
          <Camera className="size-4" /> {saved ? "Change photo" : "Upload photo"}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" onChange={onFile} />
        </label>
        {img && (
          <>
            {(
              [
                ["Zoom", zoom, setZoom, 1, 3, 0.01],
                ["Left / right", x, setX, -50, 50, 1],
                ["Up / down", y, setY, -50, 50, 1],
              ] as const
            ).map(([label, val, set, min, max, step]) => (
              <div key={label}>
                <Label htmlFor={`crop-${label}`}>{label}</Label>
                <input id={`crop-${label}`} type="range" min={min} max={max} step={step} value={val} onChange={(e) => set(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
              </div>
            ))}
            <Button type="button" onClick={save} disabled={pending} className="w-fit">
              {pending ? "Saving…" : "Save photo"}
            </Button>
          </>
        )}
        <FormMessage error={error} />
        <p className="text-xs text-muted">Your photo shows on boards, chat and the dashboard. Initials are shown until you add one.</p>
      </div>
    </div>
  );
}
