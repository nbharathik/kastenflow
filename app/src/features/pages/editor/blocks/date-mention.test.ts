// Days in a page's text: how a link to one reads, that the file stays as it
// is, and that another day picked in the calendar is one change.

import { NodeSelection, TextSelection } from "@milkdown/kit/prose/state";
import { undo } from "@milkdown/kit/prose/history";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { longDay, mentionDay } from "../../../../lib/dates";
import { announceWake } from "../../../../lib/wake";
import { findText, useTestEditor } from "../../../../test/editor";
import type { LinkProvider } from "../links";

const open = vi.fn();
const create = vi.fn();
const links: LinkProvider = {
  pages: () => [{ title: "Host", path: "pages/host.md" }],
  open,
  create,
  embed: (target) => (target === "Host" ? { stamp: "1", load: async () => ({ title: "Host", markdown: "On [[2026-10-08]] and [[2026-10-08|the day]]\n", url: (src) => src }) } : null),
};
const editor = useTestEditor({ links });

const mentions = () => [...editor.view.dom.querySelectorAll<HTMLElement>(".kasten-mention")];
const words = () => mentions().map((m) => m.textContent);
const press = (dom: HTMLElement, init: MouseEventInit = {}) => dom.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, ...init }));
const calendar = () => document.querySelector<HTMLElement>(".ui-days-panel:not([data-state])");
const dayButton = (day: string) => vi.waitFor(() => calendar()?.querySelector<HTMLElement>(`[data-day="${day}"]`) ?? Promise.reject(new Error("no calendar yet")), { timeout: 10_000 });
const key = (dom: Element, name: string) => dom.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));

// Wednesday 7 October 2026: only the clock is faked, the editor needs its timers.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 9, 7, 10, 30) });
  open.mockClear();
  create.mockClear();
});
afterEach(async () => {
  editor.open("");
  await vi.waitFor(() => expect(calendar()).toBeNull());
  vi.useRealTimers();
});

describe("a link to a day", () => {
  it("reads as the day, with the year when it is another one and not near, and keeps words of its own", () => {
    const body = "[[2026-10-07]] [[2026-10-08]] [[2026-10-06]] [[2026-10-16]] [[2027-03-01]] [[2027-01-01|the launch]] [[2027-01-01]]\n";
    editor.open(body);
    expect(words()).toEqual(["Today", "Tomorrow", "Yesterday", mentionDay("2026-10-16", "2026-10-07"), mentionDay("2027-03-01", "2026-10-07"), "the launch", mentionDay("2027-01-01", "2026-10-07")]);
    expect(words()[3]).not.toContain("2026");
    expect(words()[4]).toContain("2027");
    expect(words()[6]).not.toContain("2027");
    expect(mentions()[5]!.getAttribute("aria-label")).toBe(`the launch, ${longDay("2027-01-01")}`);
    expect(mentions().some((m) => m.classList.contains("is-missing"))).toBe(false);
    expect(editor.save()).toBe(body);
  });

  it("treats a day that does not exist as a page that is not there, as before", () => {
    editor.open("See [[2026-13-45]] and @2026-13-45 here\n");
    expect(words()).toEqual(["2026-13-45"]);
    expect(mentions()[0]!.classList.contains("is-missing")).toBe(true);
    press(mentions()[0]!);
    expect(create).toHaveBeenCalledWith("2026-13-45", true);
    expect(calendar()).toBeNull();
  });

  it("follows the clock, in embedded pages and plain text too", async () => {
    editor.open("Due [[2026-10-08]] or @2026-10-08 then\n\n![[Host]]\n");
    const inside = () => [...editor.view.dom.querySelectorAll(".kasten-embed-link")].map((l) => l.textContent);
    await vi.waitFor(() => expect(inside()).toEqual(["Tomorrow", "the day"]));
    vi.setSystemTime(new Date(2026, 9, 8, 7, 0));
    announceWake();
    expect(words()).toEqual(["Today", "Today"]);
    expect(inside()).toEqual(["Today", "the day"]);
  });

  it("opens the day in a new tab with Ctrl and a click, and makes no page", () => {
    editor.open("Due [[2027-01-01]] now\n");
    press(mentions()[0]!, { ctrlKey: true });
    expect(open).toHaveBeenCalledWith("2027-01-01", "tab");
    expect(create).not.toHaveBeenCalled();
  });
});

describe("the calendar on a day", () => {
  it("changes the link in one step that one undo takes back, and keeps its words", async () => {
    const body = "Due [[2026-10-16|the *launch*]] now\n";
    editor.open(body);
    press(mentions()[0]!);
    const day = await dayButton("2026-10-20");
    expect(calendar()!.querySelector('[aria-selected="true"] button')!.getAttribute("data-day")).toBe("2026-10-16");
    day.click();
    expect(editor.save()).toBe("Due [[2026-10-20|the *launch*]] now\n");
    editor.run(undo);
    expect(editor.save()).toBe(body);
  });

  it("opens with Enter on a picked day, takes a day in words, and closes with Escape", async () => {
    editor.open("Due [[2026-10-16]] now\n");
    const { view } = editor;
    const pick = () => view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, findText(view.state.doc, "Due ") + 4)));
    pick();
    editor.press("Enter");
    key(await dayButton("2026-10-16"), "Escape");
    await vi.waitFor(() => expect(calendar()).toBeNull());
    expect(editor.save()).toBe("Due [[2026-10-16]] now\n");

    editor.press("Enter");
    key(await dayButton("2026-10-16"), "t");
    const field = calendar()!.querySelector("input")!;
    await vi.waitFor(() => expect(field.value).toBe("t"));
    expect(document.activeElement).toBe(field);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, "tomorrow");
    field.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(calendar()!.querySelector(".ui-days-says")!.textContent).toContain(longDay("2026-10-08")));
    key(field, "Enter");
    expect(editor.save()).toBe("Due [[2026-10-08]] now\n");
  });

  it("opens the day itself", async () => {
    editor.open("Due [[2026-10-16]] now\n");
    press(mentions()[0]!);
    await dayButton("2026-10-16");
    [...calendar()!.querySelectorAll("button")].find((b) => b.textContent === "Open the day")!.click();
    expect(open).toHaveBeenCalledWith("2026-10-16", "here");
    expect(editor.save()).toBe("Due [[2026-10-16]] now\n");
  });
});

describe("@ and a day as plain text", () => {
  const body = "Pay @2026-10-16, (@2026-10-07) not a@2026-10-07, `@2026-10-07` or [@2026-10-07]\n";

  it("is drawn as a day and stays as it was written", async () => {
    editor.open(body);
    const both = [mentionDay("2026-10-16", "2026-10-07"), "Today"];
    expect(words()).toEqual(both);
    expect(editor.save()).toBe(body);
    // A page that is only read shows the day, wherever its caret is.
    editor.caret("Pay ", true);
    expect(words()).toEqual(both);
    // Its own words come back beside the caret once the page has the keyboard, and go again with it.
    editor.view.focus();
    await vi.waitFor(() => expect(words()).toEqual(["Today"]));
    editor.view.dom.blur();
    await vi.waitFor(() => expect(words()).toEqual(both));
  });

  it("changes to the day picked, without becoming a link", async () => {
    editor.open(body);
    press(mentions()[0]!);
    (await dayButton("2026-10-20")).click();
    expect(editor.save()).toBe(body.replace("2026-10-16", "2026-10-20"));
    editor.run(undo);
    expect(editor.save()).toBe(body);
  });

  it("becomes a link when it is typed with a space after it", () => {
    editor.open("").type("Pay @2026-10-16 09:00");
    expect(editor.save()).toBe("Pay [[2026-10-16]] 09:00\n");
    editor.open("").type("Pay @2026-13-45 x");
    expect(editor.save()).toBe("Pay @2026-13-45 x\n");
  });
});

describe("highlight from the keys", () => {
  it("is what Ctrl+Shift+H repeats once it was picked in the colour menu", async () => {
    const { applyColor } = await import("./color");
    editor.open("one two \n");
    const select = (text: string) => {
      const from = findText(editor.doc, text);
      editor.view.dispatch(editor.view.state.tr.setSelection(TextSelection.create(editor.doc, from, from + text.length)));
    };
    select("one ");
    editor.view.dispatch(applyColor(editor.view.state, editor.view.state.schema.marks.highlight!, "yellow"));
    expect(editor.save().trimEnd()).toBe("==one== two");
    select("two");
    editor.press("h", { ctrlKey: true, shiftKey: true });
    expect(editor.save().trimEnd()).toMatch(/==.*two==$/);
    editor.press("h", { ctrlKey: true, shiftKey: true });
    expect(editor.save().trimEnd()).toBe("==one== two");
  });
});
