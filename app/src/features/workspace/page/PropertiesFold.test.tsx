// Folding a page's properties: the default rule, a page's own choice, the
// keyboard, and that folding never touches the file.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { pageMenuEntries } from "../../../shell/page-menu";
import type { MenuEntry } from "../../../shell/menu-types";
import { useShell } from "../../../lib/store";
import { actionFor, runFor } from "../shortcuts";
import { MemoryVault } from "../preview/memory-vault";
import { usePrefs } from "../prefs";
import { useWorkspace } from "../store";
import { addAtTop } from "./at-top";
import { NotePage } from "./NotePage";
import { firstValues, restWords } from "./PropertiesFold";
import { FOLD_ABOVE, foldEveryPage, isFolded } from "./properties-fold";

const MANY = "---\ntitle: Many\ntags: [paper, idea]\nprops:\n  a: one\n  b: two\n  c: three\n  d: four\n  e: five\n  f: six\n  g: seven\n---\nBody.\n";
const SEED = {
  "library/many.md": MANY,
  "library/few.md": "---\ntitle: Few\ntags: [paper]\nprops:\n  mood: calm\n---\nBody.\n",
  "library/plain.md": "---\ntitle: Plain\n---\nNothing else.\n",
};

let vault: MemoryVault;
const text = async (path: string) => (await vault.read(path)).text;
const props = () => screen.getByRole("region", { name: "Properties" });
/** The line that folds and unfolds them. */
const line = () => within(props()).getByRole("button", { name: "Properties" });
const isOpen = () => line().getAttribute("aria-expanded") === "true";

async function open(path: string) {
  useWorkspace.setState({ place: { view: "home" }, back: [], forward: [], toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.getState().openPath(path);
  useShell.setState({ panels: [] });
  render(<NotePage client={vault} path={path} />);
  const editor = await screen.findByTestId("page-editor", {}, { timeout: 20_000 });
  await expect.poll(() => editor.querySelector(".ProseMirror") !== null, { timeout: 20_000 }).toBe(true);
}

beforeEach(() => {
  localStorage.clear();
  usePrefs.setState({ propsFold: "auto", propsFolded: {} });
  vault = new MemoryVault(SEED);
});
afterEach(cleanup);

describe("the default rule", () => {
  it("shows, folds, or folds past three properties", () => {
    expect(isFolded("shown", undefined, 20)).toBe(false);
    expect(isFolded("folded", undefined, 0)).toBe(true);
    expect(isFolded("auto", undefined, FOLD_ABOVE)).toBe(false);
    expect(isFolded("auto", undefined, FOLD_ABOVE + 1)).toBe(true);
  });

  it("gives way to a page's own choice", () => {
    expect(isFolded("auto", false, 9)).toBe(false);
    expect(isFolded("shown", true, 1)).toBe(true);
  });
});

describe("the first values in the line", () => {
  it("are two short ones in words, and a first and a last day are one", () => {
    const year = new Date().getFullYear();
    const line = (props: Record<string, unknown>) => firstValues(props).map((v) => [v.text, v.of]);
    expect(line({ done: true, status: "In progress", start: `${year}-09-23`, end: `${year}-11-28`, who: "Ana" })).toEqual([["In progress", 1], ["Sep 23 to Nov 28", 2]]);
    expect(line({ about: "x".repeat(60), map: { a: 1 }, page: "[[library/a|A page]]", people: ["Ana", "Ben"] })).toEqual([["A page", 1], ["Ana, Ben", 1]]);
  });
});

describe("the end of the line", () => {
  it("counts what the line does not say, and leaves out what the page keeps for its views", () => {
    const rest = (props: Record<string, unknown>) => restWords({ props }, firstValues(props));
    expect(rest({ a: "one", b: "two", c: "three" })).toBe("1 more");
    expect(rest({ a: "one", b: "", c: null, d: "" })).toBe("3 more");
    expect(rest({ a: "one", home: "notes" })).toBeNull();
    expect(rest({ a: "", b: [] })).toBe("Empty");
    expect(rest({ done: true })).toBe("1");
    expect(rest({})).toBe("Empty");
  });
});

describe("properties under the title", () => {
  it("fold into one line past three properties, and the tags have a line of their own", async () => {
    await open("library/many.md");
    expect(isOpen()).toBe(false);
    // The first values are in the line, in words, and how many more there are.
    expect(["one", "two", "5 more"].every((words) => within(line()).getByText(words))).toBe(true);
    expect(within(props()).queryByLabelText("a")).toBeNull();
    expect(within(props()).queryByRole("button", { name: /Add property/ })).toBeNull();
    const tags = within(screen.getByRole("region", { name: "Tags" }));
    expect(["paper", "idea"].every((tag) => tags.getByRole("button", { name: tag }))).toBe(true);
    // What the lines begin with is the same, in the same order.
    const names = [...document.querySelectorAll(".kasten-head-line")].map((el) => el.querySelector(".kasten-head-name")!.textContent);
    expect(names).toEqual(["Properties", "Tags"]);
  });

  it("show up to three, and a click folds them", async () => {
    await open("library/few.md");
    expect(await within(props()).findByLabelText("mood")).toBeTruthy();
    // One more is added in sight, not under the pointer.
    expect(within(props()).getByRole("button", { name: "Add property" })).toBeTruthy();
    await act(async () => fireEvent.click(line()));
    expect(isOpen()).toBe(false);
    expect(within(props()).queryByLabelText("mood")).toBeNull();
    expect(within(props()).getByText("calm")).toBeTruthy();
  });

  it("unfold on a click and keep the page's choice", async () => {
    await open("library/many.md");
    await act(async () => fireEvent.click(line()));
    expect(((await within(props()).findByLabelText("a")) as HTMLInputElement).value).toBe("one");
    cleanup();
    await open("library/many.md");
    expect(await within(props()).findByLabelText("a")).toBeTruthy();
    const note = useWorkspace.getState().notes.find((n) => n.path === "library/many.md")!;
    expect(usePrefs.getState().propsFolded[note.id || note.path]).toBe(false);
    // Another page keeps the default.
    cleanup();
    await open("library/few.md");
    expect(await within(props()).findByLabelText("mood")).toBeTruthy();
  });

  it("are a button the keyboard reaches, and Ctrl+Alt+P flips the page", async () => {
    await open("library/many.md");
    expect(line().tagName).toBe("BUTTON");
    line().focus();
    expect(document.activeElement).toBe(line());
    const key = new KeyboardEvent("keydown", { key: "p", ctrlKey: true, altKey: true });
    expect(actionFor(key)).toBe(runFor("toggle-properties"));
    await act(async () => actionFor(key)!());
    expect(await within(props()).findByLabelText("a")).toBeTruthy();
    await act(async () => actionFor(key)!());
    expect(isOpen()).toBe(false);
  });

  it("keep the keyboard when they fold from inside a row", async () => {
    await open("library/few.md");
    const field = await within(props()).findByLabelText("mood");
    field.focus();
    await act(async () => runFor("toggle-properties")!());
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(line());
    expect(line().getAttribute("aria-description")).toBe("calm");
  });

  it("fold from the page's menu, which has its style too", async () => {
    await open("library/few.md");
    const note = useWorkspace.getState().notes.find((n) => n.path === "library/few.md")!;
    const rows = (list: MenuEntry[]): MenuEntry[] => list.flatMap((e) => (typeof e === "object" && "submenu" in e ? [e, ...rows(e.submenu)] : [e]));
    const menu = rows(pageMenuEntries({ note, smart: false, hasMap: false, sourceOpen: false }));
    expect(menu.some((e) => typeof e === "object" && "custom" in e && e.id === "style")).toBe(true);
    const fold = menu.find((e) => typeof e === "object" && "label" in e && e.label === "Fold properties") as { onSelect(): void };
    await act(async () => fold.onSelect());
    expect(isOpen()).toBe(false);
  });

  it("follow the setting, and Fold on every page resets each page's choice", async () => {
    usePrefs.setState({ propsFold: "shown" });
    await open("library/many.md");
    expect(await within(props()).findByLabelText("a")).toBeTruthy();
    await act(async () => foldEveryPage());
    expect(usePrefs.getState().propsFolded).toEqual({});
    expect(isOpen()).toBe(false);
  });

  it("unfold for one more, and an edit still saves", async () => {
    await open("library/plain.md");
    usePrefs.setState({ propsFold: "folded" });
    await act(async () => addAtTop("library/plain.md", "property"));
    const form = within(props()).getByRole("form", { name: "New property" });
    expect(isOpen()).toBe(true);
    fireEvent.change(within(form).getByRole("textbox", { name: "Property name" }), { target: { value: "source" } });
    fireEvent.change(within(form).getByRole("textbox", { name: "Property value" }), { target: { value: "Library" } });
    await act(async () => fireEvent.submit(form));
    await expect.poll(() => text("library/plain.md")).toMatch(/props:\n {2}source: Library\n/);
  });

  it("never write the file when folded or unfolded", async () => {
    await open("library/many.md");
    await act(async () => fireEvent.click(line()));
    expect(isOpen()).toBe(true);
    await act(async () => fireEvent.click(line()));
    expect(await text("library/many.md")).toBe(MANY);
  });
});
