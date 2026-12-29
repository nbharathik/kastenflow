// Ctrl+Z outside the text takes back the newest thing, whether that was a tag, a property, a title or words in the page.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useShell } from "../../../lib/store";
import { keepPlaceInLists } from "../../../ui/place";
import { setCell } from "../../tags/save-value";
import { MemoryVault } from "../preview/memory-vault";
import { usePrefs } from "../prefs";
import { useGlobalShortcuts } from "../shortcuts";
import { useWorkspace } from "../store";
import { redoNewest, remember, undoLast, undoNewest, useUndo } from "../undo";
import { NotePage } from "./NotePage";

const PATH = "library/draft.md";
const SEED = {
  [PATH]: "---\nid: D1\ntitle: Draft\ntags: [one, two, three]\nprops:\n  mood: calm\n---\nIntro.\n",
  "tags/one.yaml": "name: one\nproperties:\n  - {key: status, type: select, options: [Idea, Done]}\n",
};

let vault: MemoryVault;
const text = async () => (await vault.read(useWorkspace.getState().notes.find((n) => n.id === "D1")!.path)).text;
const steps = () => useUndo.getState().done.map((s) => s.text);
const undo = () => act(async () => void (await undoNewest()));

beforeEach(async () => {
  localStorage.clear();
  // The tags and properties themselves, not the one line they fold into.
  usePrefs.setState({ propsFold: "shown" });
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ place: { view: "home" }, back: [], forward: [], toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
});
afterEach(cleanup);

async function open(): Promise<HTMLElement> {
  useWorkspace.getState().openPath(PATH);
  useShell.setState({ panels: [] });
  render(<NotePage client={useWorkspace.getState().client!} path={PATH} />);
  const editor = await screen.findByTestId("page-editor", {}, { timeout: 20_000 });
  await expect.poll(() => editor.textContent, { timeout: 20_000 }).toContain("Intro.");
  // They stay unfolded for the tests after the first.
  const line = screen.queryByRole("button", { name: "Properties", expanded: false });
  if (line) fireEvent.click(line);
  return editor;
}

async function type(editor: HTMLElement, words: string): Promise<void> {
  const line = editor.querySelector(".ProseMirror p")!.firstChild as Text;
  await act(async () => {
    line.data = words;
    await Promise.resolve();
  });
}

describe("undo on a page", () => {
  it("takes back a property set under the title before anything older", async () => {
    let older = false;
    remember("Moved something", { run: () => (older = true) });
    await open();
    const mood = await within(screen.getByRole("region", { name: "Properties" })).findByLabelText("mood");
    fireEvent.change(mood, { target: { value: "bright" } });
    await act(async () => fireEvent.blur(mood));
    await expect.poll(text).toContain("mood: bright");
    await expect.poll(steps).toEqual(["Moved something", "Changed mood of “Draft”"]);
    await undo();
    expect(await text()).toBe(SEED[PATH]);
    expect(older).toBe(false);
    await act(async () => void (await redoNewest()));
    expect(await text()).toContain("mood: bright");
  });

  it("puts a tag back that was taken off, and the keyboard goes to the next one meanwhile", async () => {
    const stop = keepPlaceInLists();
    await open();
    const remove = (tag: string) => screen.getByRole("button", { name: `Remove tag ${tag}` });
    remove("two").focus();
    await act(async () => fireEvent.click(remove("two")));
    await expect.poll(text).toContain("tags: [one, three]");
    expect(document.activeElement).toBe(remove("three"));
    await act(async () => fireEvent.click(remove("three")));
    await expect.poll(() => document.activeElement?.textContent).toBe(" Add tag");
    await expect.poll(steps).toEqual(["Took #two off “Draft”", "Took #three off “Draft”"]);
    await undo();
    await undo();
    expect(useWorkspace.getState().notes.find((n) => n.id === "D1")!.tags.sort()).toEqual(["one", "three", "two"]);
    stop();
  });

  it("takes back what was typed after the last step first, and what was typed before it after", async () => {
    const editor = await open();
    await type(editor, "Intro. Before");
    let on = true;
    remember("Turned it off", { run: () => !(on = false), again: () => (on = true) });
    await type(editor, "Intro. Before and after");
    await undo();
    expect(on).toBe(true);
    expect(editor.textContent).not.toContain("after");
  });

  it("takes back the last step when nothing was typed since", async () => {
    const editor = await open();
    await type(editor, "Intro. Before");
    let on = true;
    remember("Turned it off", { run: () => !(on = false) });
    await undo();
    expect(on).toBe(false);
    expect(editor.textContent).toContain("Before");
    await undo();
    expect(editor.textContent).not.toContain("Before");
  });

  it("gives the page the title it had", async () => {
    await open();
    const title = screen.getByRole("textbox", { name: /title/i }) as HTMLTextAreaElement;
    fireEvent.change(title, { target: { value: "Final" } });
    await act(async () => fireEvent.blur(title));
    await expect.poll(steps).toEqual(["Renamed “Draft” to “Final”"]);
    await act(async () => void (await undoLast()));
    await expect.poll(() => useWorkspace.getState().notes.map((n) => n.title)).toEqual(["Draft"]);
    await expect.poll(() => (screen.getByRole("textbox", { name: /title/i }) as HTMLTextAreaElement).value).toBe("Draft");
  });
});

describe("Ctrl+Z in the text", () => {
  function Keys() {
    useGlobalShortcuts();
    return null;
  }
  const press = (editor: HTMLElement, more: object = {}) => act(async () => void fireEvent.keyDown(editor.querySelector(".ProseMirror")!, { key: "z", code: "KeyZ", ctrlKey: true, ...more }));
  const titles = () => useWorkspace.getState().notes.map((n) => n.title);

  it("takes a new title back, does it again, and leaves what other pages had done to them", async () => {
    let elsewhere = false;
    remember("Moved something", { run: () => (elsewhere = true) });
    render(<Keys />);
    const editor = await open();
    const title = screen.getByRole("textbox", { name: /title/i }) as HTMLTextAreaElement;
    fireEvent.change(title, { target: { value: "Final" } });
    await act(async () => fireEvent.blur(title));
    await expect.poll(steps).toEqual(["Moved something", "Renamed “Draft” to “Final”"]);
    await press(editor);
    await expect.poll(titles).toEqual(["Draft"]);
    await press(editor);
    expect(elsewhere).toBe(false);
    await press(editor, { key: "Z", shiftKey: true });
    await expect.poll(titles).toEqual(["Final"]);
  });
});

describe("undo of a table's cell", () => {
  it("gives the cell the value it had", async () => {
    await setCell(PATH, "status", "Idea");
    await setCell(PATH, "status", "Done");
    expect(steps()).toEqual(["Changed status of “Draft”", "Changed status of “Draft”"]);
    await undoLast();
    expect(await text()).toContain("status: Idea");
    await undoLast();
    expect(await text()).toBe(SEED[PATH]);
  });
});
