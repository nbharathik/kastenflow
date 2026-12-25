// "/smart": one pick makes a live block at the spot, and taking it back leaves
// what was typed meanwhile; pages there are already can be shown; while smart
// pages are off the menu turns them on and goes on.

import { TextSelection } from "@milkdown/kit/prose/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import type { BlockSpot, LinkProvider, SmartOff } from "../links";
import { matchChoices, SLASH_CHOICES } from "./catalog";
import { startSmartPick } from "./smart-pick";

let off: SmartOff | null = null;
let takeOut: (() => boolean) | null | undefined;
let spot: BlockSpot | undefined;
let closed: (() => void) | undefined;

const links: LinkProvider = {
  pages: () => [],
  open: vi.fn(),
  smartOff: () => off,
  smartStarters: () => [
    { id: "tracker", name: "Tracker", summary: "Tick off", icon: "todo", words: "status" },
    { id: "habits", name: "Habit tracker", summary: "Each day", icon: "check", words: "streak" },
  ],
  smartPages: () => [{ embed: "library/trip.md|Trip", title: "Trip" }],
  createSmart: vi.fn(async (starter: string) => ({ embed: `Made ${starter}`, placed: (how: (() => boolean) | null) => void (takeOut = how) })),
  blockGallery: vi.fn((at: BlockSpot, done: () => void) => {
    spot = at;
    closed = done;
  }),
  askSmart: vi.fn(),
};
const editor = useTestEditor({ links });
const items = () => [...document.querySelectorAll<HTMLElement>(".kasten-menu .kasten-menu-item")];
const keys = () => items().map((i) => i.dataset.key);
const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
const click = (key: string) => items().find((i) => i.dataset.key === key)!.click();
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function openAtEnd(body: string): void {
  editor.open(body);
  const { view } = editor;
  const size = view.state.doc.content.size;
  const tr = view.state.tr.insert(size, view.state.schema.nodes.paragraph!.create());
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, size + 1)));
  startSmartPick(view, editor.ctx, size + 1);
}

beforeEach(() => {
  off = null;
  takeOut = undefined;
});
afterEach(() => {
  press("Escape");
  document.querySelectorAll(".kasten-menu").forEach((menu) => menu.remove());
  vi.clearAllMocks();
});

describe("/smart", () => {
  it("is found by what it is called elsewhere, also while smart pages are off", () => {
    for (const word of ["smart", "widget", "habit", "dashboard"]) expect(matchChoices(SLASH_CHOICES, word)[0]!.key, word).toBe("smart-block");
  });

  it("lists the starters, the pages there are, the gallery and AI, and narrows as you type", () => {
    openAtEnd("Intro\n");
    expect(keys()).toEqual(["starter:tracker", "starter:habits", "existing", "all", "ask"]);
    press("h");
    expect(keys()).toEqual(["starter:habits", "all", "ask"]);
    press("Backspace");
    press("t");
    expect(keys()).toEqual(["starter:tracker", "starter:habits", "page:library/trip.md|Trip", "all", "ask"]);
  });

  it("makes the block in one step, and takes it back without what was typed meanwhile", async () => {
    openAtEnd("Intro\n");
    press("Enter");
    await settle();
    expect(links.createSmart).toHaveBeenCalledWith("tracker");
    expect(editor.save()).toBe("Intro\n\n![[Made tracker]]\n");
    editor.type("typed after");
    expect(takeOut!()).toBe(true);
    expect(editor.save()).toContain("typed after");
    expect(editor.save()).toContain("Intro");
    expect(editor.save()).not.toContain("Made tracker");
    // Taken out already, by hand say: nothing more to do.
    expect(takeOut!()).toBe(true);
  });

  it("shows a smart page there is", () => {
    openAtEnd("Intro\n");
    press("t");
    press("r");
    press("i");
    click("page:library/trip.md|Trip");
    expect(editor.save()).toBe("Intro\n\n![[library/trip.md|Trip]]\n");
    expect(links.createSmart).not.toHaveBeenCalled();
  });

  it("puts a pick of the gallery at the spot it was opened from", () => {
    openAtEnd("Intro\n");
    click("all");
    closed!();
    spot!.insert("widget:clock");
    expect(editor.save()).toBe("Intro\n\n![[widget:clock]]\n");
  });

  it("turns smart pages on and goes on to the starters", async () => {
    off = {
      text: "Smart pages are off.",
      label: "Turn on smart pages",
      open: async () => {
        off = null;
        return true;
      },
    };
    openAtEnd("Intro\n");
    expect(keys()).toEqual(["turn-on"]);
    press("Enter");
    await settle();
    expect(keys()[0]).toBe("starter:tracker");
    expect(links.createSmart).not.toHaveBeenCalled();
  });
});
