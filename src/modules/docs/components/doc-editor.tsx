"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { ArrowLeft, Bold, Code, Heading1, Heading2, History, Italic, List, ListOrdered, Quote, Redo2, Strikethrough, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/lib/use-realtime";
import { deleteDoc, loadDoc, restoreRevision, saveDoc } from "../server/actions";

type Json = Record<string, unknown>;
export type DocProps = {
  doc: { id: string; title: string; content: Json; version: number; projectId: string | null; projectName: string | null; editor: string | null };
  revisions: { id: string; version: number; title: string; when: string; by: string | null }[];
  me: { id: string };
  canEdit: boolean;
  canDelete: boolean;
};

const SAVE_MS = 1200;

function Tool({ editor, label, icon: Icon, active, run }: { editor: Editor; label: string; icon: typeof Bold; active?: boolean; run: (e: Editor) => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={() => run(editor)}
      className={cn("grid size-8 place-items-center rounded-md hover:bg-tint", active && "bg-marigold text-on-marigold")}
    >
      <Icon className="size-4" />
    </button>
  );
}

export function DocEditor({ doc, revisions, me, canEdit, canDelete }: DocProps) {
  const router = useRouter();
  const [title, setTitle] = useState(doc.title);
  const base = useRef(doc.version);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [state, setState] = useState<"saved" | "saving" | "dirty" | "error">("saved");
  const [conflict, setConflict] = useState<{ by: string | null } | null>(null);
  const [remoteBy, setRemoteBy] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [pending, start] = useTransition();
  const titleRef = useRef(title);
  const saveRef = useRef<(force?: boolean) => Promise<void>>(async () => {});
  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  const editor = useEditor({
    extensions: [StarterKit],
    content: doc.content,
    editable: canEdit,
    immediatelyRender: false,
    editorProps: { attributes: { class: "prose-doc min-h-[50vh] focus:outline-none", "aria-label": "Document body" } },
    // useEditor keeps its first callbacks, so go through refs to reach the current save().
    onUpdate: () => schedule(),
  });

  const save = useCallback(
    async (force = false) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (!editor || !canEdit || (!dirty.current && !force)) return;
      setState("saving");
      const r = await saveDoc(doc.id, base.current, titleRef.current || "Untitled", editor.getJSON() as Json, force);
      if (!r.ok) {
        setState("error");
        return;
      }
      const d = r.data!;
      if ("conflict" in d) {
        setConflict({ by: d.by });
        setState("dirty");
        return;
      }
      base.current = d.version;
      dirty.current = false;
      setConflict(null);
      setState("saved");
    },
    [canEdit, doc.id, editor],
  );

  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  function schedule() {
    dirty.current = true;
    setState("dirty");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void saveRef.current(), SAVE_MS);
  }

  const loadTheirs = useCallback(async () => {
    const r = await loadDoc(doc.id);
    if (!r.ok || !editor) return;
    editor.commands.setContent(r.data!.content, { emitUpdate: false });
    setTitle(r.data!.title);
    base.current = r.data!.version;
    dirty.current = false;
    setConflict(null);
    setRemoteBy(null);
    setState("saved");
  }, [doc.id, editor]);

  useRealtime([`doc:${doc.id}`], (_c, data) => {
    const d = data as { type: string; version: number; by: string; name: string };
    if (d.type !== "saved" || d.by === me.id || d.version <= base.current) return;
    if (!dirty.current) void loadTheirs();
    else setRemoteBy(d.name);
  });

  useEffect(() => {
    const flush = () => void save();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [save]);

  const marks = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            strike: e.isActive("strike"),
            h1: e.isActive("heading", { level: 1 }),
            h2: e.isActive("heading", { level: 2 }),
            bullet: e.isActive("bulletList"),
            ordered: e.isActive("orderedList"),
            quote: e.isActive("blockquote"),
            code: e.isActive("codeBlock"),
          }
        : null,
  });

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={doc.projectId ? `/docs?project=${doc.projectId}` : "/docs"} className="inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-text">
          <ArrowLeft className="size-4" /> {doc.projectName ?? "Docs"}
        </Link>
        <span className="font-mono text-xs text-muted" aria-live="polite">
          {!canEdit ? "View only" : state === "saving" ? "Saving…" : state === "dirty" ? "Unsaved changes" : state === "error" ? "Couldn't save. Check your connection." : "Saved"}
        </span>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="secondary" aria-expanded={showHistory} onClick={() => setShowHistory((v) => !v)}>
            <History /> Versions
          </Button>
          {canDelete && (
            <Button
              size="sm"
              variant="ghost"
              aria-label="Delete doc"
              disabled={pending}
              onClick={() =>
                confirm("Delete this doc and all its versions?") &&
                start(async () => {
                  const r = await deleteDoc(doc.id);
                  if (r.ok) router.push("/docs");
                })
              }
            >
              <Trash2 />
            </Button>
          )}
        </div>
      </div>

      {(conflict || remoteBy) && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[var(--radius-control)] border-2 border-outline bg-warning-bg p-3 text-sm">
          <span className="flex-1 font-semibold">
            {conflict ? `${conflict.by ?? "Someone"} saved a newer version while you were editing.` : `${remoteBy} just saved changes.`} Your edits aren&apos;t lost yet.
          </span>
          <Button size="sm" variant="secondary" onClick={() => void loadTheirs()}>
            Load their version
          </Button>
          <Button size="sm" onClick={() => void save(true)}>
            Keep mine
          </Button>
        </div>
      )}

      <div className={cn("grid gap-4", showHistory && "lg:grid-cols-[minmax(0,1fr)_280px]")}>
        <article className="card min-w-0 p-0">
          {canEdit && editor && marks && (
            <div role="toolbar" aria-label="Formatting" className="sticky top-16 z-10 flex flex-wrap gap-0.5 rounded-t-[var(--radius-card)] border-b-2 border-outline bg-surface px-3 py-2">
              <Tool editor={editor} label="Heading 1" icon={Heading1} active={marks.h1} run={(e) => e.chain().focus().toggleHeading({ level: 1 }).run()} />
              <Tool editor={editor} label="Heading 2" icon={Heading2} active={marks.h2} run={(e) => e.chain().focus().toggleHeading({ level: 2 }).run()} />
              <Tool editor={editor} label="Bold" icon={Bold} active={marks.bold} run={(e) => e.chain().focus().toggleBold().run()} />
              <Tool editor={editor} label="Italic" icon={Italic} active={marks.italic} run={(e) => e.chain().focus().toggleItalic().run()} />
              <Tool editor={editor} label="Strikethrough" icon={Strikethrough} active={marks.strike} run={(e) => e.chain().focus().toggleStrike().run()} />
              <Tool editor={editor} label="Bullet list" icon={List} active={marks.bullet} run={(e) => e.chain().focus().toggleBulletList().run()} />
              <Tool editor={editor} label="Numbered list" icon={ListOrdered} active={marks.ordered} run={(e) => e.chain().focus().toggleOrderedList().run()} />
              <Tool editor={editor} label="Quote" icon={Quote} active={marks.quote} run={(e) => e.chain().focus().toggleBlockquote().run()} />
              <Tool editor={editor} label="Code block" icon={Code} active={marks.code} run={(e) => e.chain().focus().toggleCodeBlock().run()} />
              <span className="mx-1 w-px bg-line" />
              <Tool editor={editor} label="Undo" icon={Undo2} run={(e) => e.chain().focus().undo().run()} />
              <Tool editor={editor} label="Redo" icon={Redo2} run={(e) => e.chain().focus().redo().run()} />
            </div>
          )}
          <div className="px-6 py-6 sm:px-10">
            <input
              aria-label="Title"
              value={title}
              readOnly={!canEdit}
              onChange={(e) => {
                setTitle(e.target.value);
                titleRef.current = e.target.value;
                schedule();
              }}
              className="mb-4 w-full bg-transparent font-display text-4xl font-bold tracking-tight focus:outline-none"
              placeholder="Untitled"
            />
            <EditorContent editor={editor} />
          </div>
        </article>

        {showHistory && (
          <aside aria-label="Versions" className="card flex max-h-[70vh] flex-col gap-2 overflow-y-auto p-4">
            <h2 className="font-display text-lg font-bold">Versions</h2>
            {revisions.length === 0 ? (
              <p className="text-sm text-muted">Versions appear here as people edit.</p>
            ) : (
              <ol className="flex flex-col">
                {revisions.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 border-b border-line py-2 text-sm last:border-0">
                    <span>
                      <span className="block font-semibold">{r.when}</span>
                      <span className="text-xs text-muted">
                        v{r.version} · {r.by ?? "Someone"}
                      </span>
                    </span>
                    {canEdit && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={pending}
                        onClick={() =>
                          confirm("Restore this version? The current text is kept as a version too.") &&
                          start(async () => {
                            const res = await restoreRevision(doc.id, r.id);
                            if (res.ok) await loadTheirs();
                            router.refresh();
                          })
                        }
                      >
                        Restore
                      </Button>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
