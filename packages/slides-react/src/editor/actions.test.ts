import type { Slide } from "@kasten-slides/wasm";
import { describe, expect, it, vi } from "vitest";

import { plainDeck } from "../render/testing/decks.ts";
import { defaultActions } from "./actions.ts";
import type { SlidesHost } from "./host.ts";
import type { EditorSession } from "./session/session.ts";

const present = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../present/start.ts", () => ({ presentDeck: present }));

const slide = (id: string, extra: Partial<Slide> = {}): Slide => ({ id, layout: "blank", elements: [], ...extra });

function setup(slides: Slide[], shows: { id: string; name: string; slides: string[] }[] = []) {
  const { deck } = plainDeck([]);
  const made = { file: { name: "x", bytes: new Uint8Array(), type: "" }, warnings: [] };
  const exports = { png: vi.fn(async () => made), pdf: vi.fn(async () => made), html: vi.fn(async () => made), pptx: vi.fn(async () => made), markdown: vi.fn(() => made), print: vi.fn(async () => {}) };
  const notify = vi.fn();
  const host = { notify, deliver: vi.fn(async () => {}) } as unknown as SlidesHost;
  const commitOpen = vi.fn();
  const session = { deck: { ...deck, slides, present: { ...deck.present, shows } }, state: { slideId: "a" }, exports, host, commitOpen } as unknown as EditorSession;
  present.mockClear();
  return { actions: defaultActions(session, host), exports, notify, commitOpen };
}

const HIDDEN = "Every slide in this deck is hidden. Turn off “Skip slide” on at least one of them and try again.";

describe("a deck with every slide hidden", () => {
  const slides = [slide("a", { hidden: true }), slide("b", { hidden: true })];

  it("is told of in words, the same for presenting, printing and every file that leaves hidden slides out", async () => {
    const { actions, exports, notify } = setup(slides);
    actions.present?.("start");
    actions.print?.();
    actions.pdf?.({ steps: "final", notes: false });
    actions.png?.({ scope: "all", scale: 1, steps: "final" });
    actions.exportAs?.("html");
    await Promise.resolve();
    expect(notify.mock.calls).toEqual([[HIDDEN], [HIDDEN], [HIDDEN], [HIDDEN], [HIDDEN]]);
    expect(present).not.toHaveBeenCalled();
    for (const make of [exports.print, exports.pdf, exports.png, exports.html]) expect(make).not.toHaveBeenCalled();
  });

  it("still gives the picture of the slide being edited, and the files that keep hidden slides", async () => {
    const { actions, exports, notify } = setup(slides);
    actions.png?.({ scope: "current", scale: 1, steps: "final" });
    actions.exportAs?.("pptx", { includeHidden: true });
    actions.exportAs?.("markdown");
    await Promise.resolve();
    expect(exports.png).toHaveBeenCalledTimes(1);
    expect(exports.pptx).toHaveBeenCalledTimes(1);
    expect(exports.markdown).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
  });

  it("can still be presented as a custom show, which plays the slides it names", async () => {
    const { actions, notify } = setup(slides, [{ id: "short", name: "Short", slides: ["b"] }]);
    actions.present?.("start", { show: "short" });
    await vi.waitFor(() => expect(present).toHaveBeenCalledTimes(1));
    expect(notify).not.toHaveBeenCalled();
  });
});

describe("words typed a moment ago", () => {
  it("are in the deck before anything is shown, printed or made of it", () => {
    const { actions, commitOpen } = setup([slide("a")]);
    actions.present?.("start");
    actions.print?.();
    actions.pdf?.({ steps: "final", notes: false });
    actions.png?.({ scope: "current", scale: 1, steps: "final" });
    actions.exportAs?.("pptx");
    expect(commitOpen).toHaveBeenCalledTimes(5);
  });
});
