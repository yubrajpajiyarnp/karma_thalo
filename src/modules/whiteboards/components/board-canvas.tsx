"use client";
import "@excalidraw/excalidraw/index.css";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Copy, Link2, ListPlus, Share2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { FormMessage, Input, Label, Select } from "@/components/ui/primitives";
import { elementText, mergeElements, sceneVersion, type SceneElement } from "@/lib/scene";
import { useRealtime } from "@/lib/use-realtime";
import { boardPresence, loadScene, saveScene, setBoardSharing, stickyToTask } from "../server/actions";

// Excalidraw touches `window` on import, so it only ever loads in the browser.
const Excalidraw = dynamic(() => import("@excalidraw/excalidraw").then((m) => m.Excalidraw), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-muted">Loading the canvas…</div>,
});

// Minimal surface of the Excalidraw imperative API that we use.
type Api = {
  getSceneElementsIncludingDeleted: () => readonly SceneElement[];
  getFiles: () => Record<string, unknown>;
  updateScene: (s: { elements?: readonly unknown[]; captureUpdate?: unknown }) => void;
  addFiles: (f: unknown[]) => void;
  scrollToContent: (target?: unknown, opts?: unknown) => void;
};

type Link = { elementId: string; taskId: string; title: string; status: string | null; assignee: string | null; projectId: string | null };

export type BoardProps = {
  board: { id: string; title: string; projectId: string | null; projectName: string | null; clientVisible: boolean; shareToken: string | null; elements: SceneElement[]; files: Record<string, unknown>; skeleton: unknown[] | null };
  links: Link[];
  me: { id: string; name: string };
  canEdit: boolean;
  canShareClient: boolean;
  projects: { id: string; name: string }[];
  people: { id: string; name: string }[];
};

const SAVE_MS = 900;

export function BoardCanvas({ board, links, me, canEdit, canShareClient, projects, people }: BoardProps) {
  const router = useRouter();
  const api = useRef<Api | null>(null);
  const lastSent = useRef(sceneVersion(board.elements));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef<Promise<unknown> | null>(null);
  const [status, setStatus] = useState<"saved" | "saving" | "error">("saved");
  const [selected, setSelected] = useState<{ id: string; text: string } | null>(null);
  const [here, setHere] = useState<Record<string, { name: string; at: number }>>({});
  const [dark, setDark] = useState(false);
  const lastPing = useRef(0);

  useEffect(() => {
    const el = document.documentElement;
    const read = () => setDark(el.classList.contains("dark"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const a = api.current;
    if (!a || !canEdit) return;
    const els = a.getSceneElementsIncludingDeleted();
    const v = sceneVersion(els);
    if (v === lastSent.current) return;
    setStatus("saving");
    const p = saveScene(board.id, els as SceneElement[], a.getFiles());
    saving.current = p;
    const r = await p;
    saving.current = null;
    if (r.ok) {
      lastSent.current = v;
      setStatus("saved");
    } else setStatus("error");
  }, [board.id, canEdit]);

  // Save on leave.
  useEffect(() => {
    const onHide = () => void flush();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      void flush();
    };
  }, [flush]);

  const pullRemote = useCallback(async () => {
    if (saving.current) await saving.current;
    if (timer.current) await flush();
    const r = await loadScene(board.id);
    const a = api.current;
    if (!r.ok || !a) return;
    const merged = mergeElements(a.getSceneElementsIncludingDeleted(), r.data!.elements);
    const { CaptureUpdateAction } = await import("@excalidraw/excalidraw");
    a.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER });
    const files = Object.values(r.data!.files ?? {});
    if (files.length) a.addFiles(files);
    lastSent.current = sceneVersion(merged);
  }, [board.id, flush]);

  useRealtime([`board:${board.id}`], (_c, data) => {
    const d = data as { type: string; by?: string; userId?: string; name?: string };
    if (d.type === "scene" && d.by !== me.id) void pullRemote();
    else if (d.type === "presence" && d.userId && d.userId !== me.id) {
      // Someone new arrived: say hello back so they see us now, not at our next ping.
      if (!here[d.userId] && Date.now() - lastPing.current > 3_000) {
        lastPing.current = Date.now();
        void boardPresence(board.id);
      }
      setHere((h) => ({ ...h, [d.userId!]: { name: d.name ?? "Someone", at: Date.now() } }));
    }
    else if (d.type === "links") router.refresh();
  });

  // Presence ping, and forget people we haven't heard from in 45 s.
  useEffect(() => {
    void boardPresence(board.id);
    const t = setInterval(() => {
      void boardPresence(board.id);
      setHere((h) => Object.fromEntries(Object.entries(h).filter(([, v]) => Date.now() - v.at < 45_000)));
    }, 20_000);
    return () => clearInterval(t);
  }, [board.id]);

  const onApi = useCallback(
    async (a: Api) => {
      api.current = a;
      // First open of a board made from a template: build the template elements and save them.
      if (board.skeleton?.length && board.elements.length === 0 && canEdit) {
        // Wait for Excalidraw to mount and its fonts to load, so labels are measured correctly.
        await new Promise((r) => setTimeout(r, 50));
        await document.fonts.ready;
        const { convertToExcalidrawElements } = await import("@excalidraw/excalidraw");
        const els = convertToExcalidrawElements(board.skeleton as Parameters<typeof convertToExcalidrawElements>[0], { regenerateIds: true });
        a.updateScene({ elements: els });
        a.scrollToContent(undefined, { fitToContent: true });
        void flush();
      }
    },
    [board.elements.length, board.skeleton, canEdit, flush],
  );

  const others = Object.values(here);
  const linked = new Set(links.map((l) => l.elementId));

  return (
    <div className="flex h-[calc(100dvh-12rem-env(safe-area-inset-bottom))] min-h-[420px] flex-col gap-3 lg:h-[calc(100dvh-7.5rem)]">
      <header className="flex flex-wrap items-center gap-3">
        <Link href={board.projectId ? `/whiteboards?project=${board.projectId}` : "/whiteboards"} className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-text">
          <ArrowLeft className="size-4" /> {board.projectName ?? "Whiteboards"}
        </Link>
        <h1 className="font-display text-2xl font-bold tracking-tight">{board.title}</h1>
        {board.clientVisible && <Chip tone="marigold">Shared with client</Chip>}
        <span className="flex items-center gap-1.5 text-sm text-muted" title={[me.name, ...others.map((o) => o.name)].join(", ")}>
          <Users className="size-4" />
          <span className="size-2 rounded-full bg-success" aria-hidden /> {others.length + 1} here now
        </span>
        <span className="font-mono text-xs text-muted" aria-live="polite">
          {!canEdit ? "View only" : status === "saving" ? "Saving…" : status === "error" ? "Not saved, retrying on next change" : "Autosaved"}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          {canEdit && selected && !linked.has(selected.id) && <StickyTaskDialog boardId={board.id} sticky={selected} projectId={board.projectId} projects={projects} people={people} onDone={() => router.refresh()} />}
          {canEdit && <ShareDialog boardId={board.id} token={board.shareToken} clientVisible={board.clientVisible} canShareClient={canShareClient} />}
        </div>
      </header>

      <div className="card relative min-h-0 flex-1 overflow-hidden p-0" data-testid="board-canvas">
        <Excalidraw
          excalidrawAPI={(a) => void onApi(a as unknown as Api)}
          initialData={{ elements: board.elements as never, files: board.files as never, appState: { viewBackgroundColor: dark ? "#14163a" : "#F6F2EA" }, scrollToContent: true }}
          viewModeEnabled={!canEdit}
          theme={dark ? "dark" : "light"}
          UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: { saveFileToDisk: true } } }}
          onChange={(els, appState) => {
            const ids = Object.keys(appState.selectedElementIds ?? {});
            const one = ids.length === 1 ? (els as unknown as SceneElement[]).find((e) => e.id === ids[0]) : undefined;
            const text = one ? elementText(one, els as unknown as SceneElement[]).trim() : "";
            const next = one && text ? { id: one.id, text } : null;
            setSelected((cur) => (cur?.id === next?.id && cur?.text === next?.text ? cur : next));
            if (!canEdit) return;
            if (sceneVersion(els as unknown as SceneElement[]) !== lastSent.current) {
              if (timer.current) clearTimeout(timer.current);
              timer.current = setTimeout(() => void flush(), SAVE_MS);
            }
          }}
        />
      </div>

      {links.length > 0 && (
        <section aria-label="Tasks from this board" className="flex flex-wrap items-center gap-2 text-sm">
          <span className="label-mono text-muted">Linked to board:</span>
          {links.map((l) => (
            <Link key={l.taskId} href={l.projectId ? `/projects/${l.projectId}?task=${l.taskId}` : `/my-work?task=${l.taskId}`} className="rounded-full border-2 border-outline bg-surface px-3 py-1 hover:bg-tint">
              <span className="font-semibold">{l.title}</span> → {l.status ?? "To do"}
              {l.assignee ? `, ${l.assignee}` : ""}
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}

function StickyTaskDialog({ boardId, sticky, projectId, projects, people, onDone }: { boardId: string; sticky: { id: string; text: string }; projectId: string | null; projects: { id: string; name: string }[]; people: { id: string; name: string }[]; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="marigold">
          <ListPlus /> Create task from sticky
        </Button>
      </DialogTrigger>
      <DialogContent title="Create a task from this sticky" description="The board keeps a link to the task and shows its status.">
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            start(async () => {
              const r = await stickyToTask({ boardId, elementId: sticky.id, title: String(f.get("title")), projectId: (f.get("projectId") as string) || null, assigneeId: (f.get("assigneeId") as string) || null });
              if (!r.ok) return setError(r.error);
              setOpen(false);
              onDone();
            });
          }}
        >
          <div>
            <Label htmlFor="st-title">Task</Label>
            <Input id="st-title" name="title" defaultValue={sticky.text.replace(/\s+/g, " ").slice(0, 200)} required />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="st-project">Project</Label>
              <Select id="st-project" name="projectId" defaultValue={projectId ?? ""}>
                <option value="">No project (personal)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="st-assignee">Assign to</Label>
              <Select id="st-assignee" name="assigneeId" defaultValue="">
                <option value="">Nobody yet</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <FormMessage error={error} />
          <Button type="submit" disabled={pending} className="justify-self-end">
            {pending ? "Creating…" : "Create task"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ShareDialog({ boardId, token, clientVisible, canShareClient }: { boardId: string; token: string | null; clientVisible: boolean; canShareClient: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = token ? `${typeof window === "undefined" ? "" : window.location.origin}/share/board/${token}` : null;
  const act = (opts: { link?: boolean; client?: boolean }) =>
    start(async () => {
      const r = await setBoardSharing(boardId, opts);
      if (!r.ok) setError(r.error);
      router.refresh();
    });
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary">
          <Share2 /> Share
        </Button>
      </DialogTrigger>
      <DialogContent title="Share this board" description="Teammates with access to the project can always open it.">
        <div className="flex flex-col gap-4">
          <div>
            <p className="font-semibold">Read-only link</p>
            <p className="mb-2 text-sm text-muted">Anyone with the link can view, without signing in. Turn it off to break the link.</p>
            {url ? (
              <div className="flex gap-2">
                <Input readOnly value={url} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} />
                <Button
                  size="icon"
                  variant="secondary"
                  aria-label="Copy link"
                  onClick={async () => {
                    await navigator.clipboard.writeText(url);
                    setCopied(true);
                  }}
                >
                  {copied ? <Check /> : <Copy />}
                </Button>
                <Button variant="ghost" disabled={pending} onClick={() => act({ link: false })}>
                  Turn off
                </Button>
              </div>
            ) : (
              <Button size="sm" disabled={pending} onClick={() => act({ link: true })}>
                <Link2 /> Create link
              </Button>
            )}
          </div>
          {canShareClient && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-5 accent-[var(--accent)]" checked={clientVisible} disabled={pending} onChange={(e) => act({ client: e.target.checked })} />
              <span>
                <span className="block font-semibold">Show in the client portal</span>
                <span className="text-muted">The project&apos;s client can view and comment.</span>
              </span>
            </label>
          )}
          <FormMessage error={error} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
