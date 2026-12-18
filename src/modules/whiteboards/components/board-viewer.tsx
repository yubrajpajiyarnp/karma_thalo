"use client";
import "@excalidraw/excalidraw/index.css";
import dynamic from "next/dynamic";

const Excalidraw = dynamic(() => import("@excalidraw/excalidraw").then((m) => m.Excalidraw), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-muted">Loading the board…</div>,
});

/** Read-only board for share links. */
export function BoardViewer({ elements, files }: { elements: unknown[]; files: Record<string, unknown> }) {
  return (
    <Excalidraw
      initialData={{ elements: elements as never, files: files as never, appState: { viewBackgroundColor: "#F6F2EA" }, scrollToContent: true }}
      viewModeEnabled
      UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, changeViewBackgroundColor: false, toggleTheme: false, clearCanvas: false } }}
    />
  );
}
