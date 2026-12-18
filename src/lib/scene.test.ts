import { describe, expect, it } from "vitest";
import { elementText, mergeElements, sceneVersion, TEMPLATES, type SceneElement } from "./scene";

const el = (id: string, version: number, versionNonce = 1, extra: Partial<SceneElement> = {}): SceneElement => ({ id, version, versionNonce, index: `a${id}`, ...extra });

describe("mergeElements", () => {
  it("keeps the newer version of each element", () => {
    const m = mergeElements([el("1", 2), el("2", 5)], [el("1", 3), el("2", 4)]);
    expect(m.map((e) => [e.id, e.version])).toEqual([
      ["1", 3],
      ["2", 5],
    ]);
  });
  it("breaks ties with the lower nonce, so both sides agree", () => {
    const a = [el("1", 3, 9)];
    const b = [el("1", 3, 2)];
    expect(mergeElements(a, b)[0]!.versionNonce).toBe(2);
    expect(mergeElements(b, a)[0]!.versionNonce).toBe(2);
  });
  it("adds elements from both sides and keeps deletes", () => {
    const m = mergeElements([el("1", 1)], [el("2", 1), el("1", 2, 1, { isDeleted: true })]);
    expect(m).toHaveLength(2);
    expect(m.find((e) => e.id === "1")!.isDeleted).toBe(true);
  });
  it("orders by fractional index", () => {
    expect(mergeElements([el("b", 1)], [el("a", 1)]).map((e) => e.id)).toEqual(["a", "b"]);
  });
});

describe("scene helpers", () => {
  it("sums versions", () => expect(sceneVersion([el("1", 2), el("2", 3)])).toBe(5));
  it("reads sticky text from a bound text element", () => {
    const box = el("box", 1, 1, { type: "rectangle", boundElements: [{ id: "t", type: "text" }] });
    const txt = el("t", 1, 1, { type: "text", text: "Oat latte week" });
    expect(elementText(box, [box, txt])).toBe("Oat latte week");
    expect(elementText(txt, [box, txt])).toBe("Oat latte week");
  });
  it("every template builds", () => {
    for (const t of Object.values(TEMPLATES)) expect(Array.isArray(t.elements())).toBe(true);
    expect(TEMPLATES.retro!.elements().filter((e) => e.type === "frame")).toHaveLength(3);
  });
});
