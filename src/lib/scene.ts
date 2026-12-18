// Whiteboard scene helpers (DECISIONS #17). Pure: used by the server action and the canvas.

export type SceneElement = { id: string; version: number; versionNonce: number; isDeleted?: boolean; index?: string | null; [k: string]: unknown };

/** Merge two element lists by id. Higher `version` wins; on a tie the lower `versionNonce` wins (Excalidraw's rule). Deleted elements are kept as tombstones so deletes spread. */
export function mergeElements(a: readonly SceneElement[], b: readonly SceneElement[]) {
  const byId = new Map<string, SceneElement>();
  for (const e of a) byId.set(e.id, e);
  for (const e of b) {
    const cur = byId.get(e.id);
    if (!cur || e.version > cur.version || (e.version === cur.version && e.versionNonce < cur.versionNonce)) byId.set(e.id, e);
  }
  return [...byId.values()].sort((x, y) => (x.index ?? "").localeCompare(y.index ?? ""));
}

/** A cheap fingerprint to tell whether anything changed. */
export function sceneVersion(els: readonly SceneElement[]) {
  let v = 0;
  for (const e of els) v += e.version;
  return v;
}

/** Text of a sticky: a text element, or the text bound to a container. */
export function elementText(el: SceneElement, all: readonly SceneElement[]) {
  if (el.type === "text") return String(el.text ?? el.originalText ?? "");
  const bound = (el.boundElements as { id: string; type: string }[] | null | undefined)?.find((b) => b.type === "text");
  const t = bound && all.find((x) => x.id === bound.id && !x.isDeleted);
  return t ? String(t.text ?? t.originalText ?? "") : "";
}

// ---------- Templates (Excalidraw "skeleton" elements, converted on the client) ----------
type Skeleton = Record<string, unknown>;
const STICKY = ["#FFD43B", "#FFC9C9", "#B2F2BB", "#A5D8FF", "#D0BFFF"];

function frame(x: number, y: number, w: number, h: number, name: string): Skeleton {
  return { type: "frame", x, y, width: w, height: h, name, children: [] };
}
function sticky(x: number, y: number, text: string, color = STICKY[0]): Skeleton {
  return { type: "rectangle", x, y, width: 160, height: 120, backgroundColor: color, fillStyle: "solid", strokeColor: "#1B1F4B", roundness: { type: 3 }, label: { text, fontSize: 20 } };
}

export const TEMPLATES: Record<string, { label: string; hint: string; elements: () => Skeleton[] }> = {
  blank: { label: "Blank", hint: "An empty canvas", elements: () => [] },
  brainstorm: {
    label: "Brainstorm",
    hint: "A frame of stickies to fill in and vote on",
    elements: () => [frame(0, 0, 760, 360, "What could we try?"), ...["Idea 1", "Idea 2", "Idea 3", "Idea 4"].map((t, i) => sticky(30 + i * 180, 60, t, STICKY[i % STICKY.length]))],
  },
  retro: {
    label: "Retro",
    hint: "Went well · To improve · Actions",
    elements: () =>
      ["Went well", "To improve", "Actions"].flatMap((name, i) => [frame(i * 300, 0, 280, 520, name), sticky(i * 300 + 60, 40, "Add a sticky", STICKY[[2, 1, 3][i]!])]),
  },
  userflow: {
    label: "User flow",
    hint: "Steps joined by arrows",
    elements: () => {
      const steps = ["Land on page", "Pick product", "Checkout", "Done!"];
      const out: Skeleton[] = [];
      steps.forEach((t, i) => {
        out.push({ type: "rectangle", id: `step-${i}`, x: i * 240, y: 0, width: 180, height: 80, strokeColor: "#1B1F4B", backgroundColor: i === steps.length - 1 ? "#B2F2BB" : "#FFFFFF", fillStyle: "solid", roundness: { type: 3 }, label: { text: t } });
        if (i > 0) out.push({ type: "arrow", x: i * 240 - 58, y: 40, width: 56, height: 0, start: { id: `step-${i - 1}` }, end: { id: `step-${i}` } });
      });
      return out;
    },
  },
  moodboard: {
    label: "Moodboard",
    hint: "Frames for colour, type and references",
    elements: () => [frame(0, 0, 400, 300, "Colour"), frame(420, 0, 400, 300, "Type"), frame(0, 320, 820, 320, "References")],
  },
};
