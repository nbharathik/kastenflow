// Words typed in an open text box or table cell are in the deck a moment after the last key, and at once when the editor saves or closes,
// without the box being left first: Save now, closing the tab, quitting and switching vault all go through `flush` or `dispose`. However often
// they are written, one visit to a box is one step of undo.

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TextSelection } from "prosemirror-state";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { viewOfHandle } from "../../text/handle.ts";
import { installDomShims } from "../../text/test-support.ts";
import { table, textBox } from "../factory.ts";
import { MemoryHost } from "../memory-host.ts";
import { addTextBoxNow } from "../quick-add/add.ts";
import { memoryJournal } from "../recovery/journal.ts";
import { JOURNAL_DELAY, detect, follow, keyOf, recover } from "../recovery/recovery.ts";
import { findElement } from "../session/scope.ts";
import { EditorSession } from "../session/session.ts";
import { WRITE_DELAY } from "../text-ui/open-words.ts";
import { EditorUi } from "../ui-state.ts";
import { SlideCanvas } from "./SlideCanvas.tsx";
import { typeIntoSelection } from "./type-in.ts";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

beforeAll(() => {
  Object.assign(HTMLElement.prototype, { hasPointerCapture: () => false, setPointerCapture: () => {}, releasePointerCapture: () => {} });
  installDomShims();
});

async function open() {
  const host = new MemoryHost();
  const session = new EditorSession(await newDeck("Talk"), host, { saveDelay: 60_000 });
  const ui = new EditorUi();
  ui.setZoom(1);
  session.slides.add({ layout: "blank" });
  const view = render(<SlideCanvas session={session} ui={ui} />);
  /** Every run of words in the last saved deck, one after the other (the file is the deck as JSON). */
  const saved = (): string => [...(host.saved ?? "").matchAll(/"t": "([^"]*)"/g)].map((m) => m[1]).join("|");
  return { session, ui, host, view, saved };
}

describe("a text box that is open", () => {
  it("is saved by flush, with the words typed so far, and stays open", async () => {
    const { session, ui, saved } = await open();
    const [id] = session.elements.insert([textBox({ x: 100, y: 100, w: 300, h: 56 }, "One")]) as [string];
    await act(() => session.flush());
    act(() => session.startEditing(id));
    act(() => ui.state.text!.insertText(" two and three"));
    expect(saved()).not.toContain("two and three");

    await act(() => session.flush());

    expect(saved()).toContain("One two and three");
    expect(session.state.editing).toBe(id);
    // Typing goes on after it: the next save has that too.
    act(() => ui.state.text!.insertText(" four"));
    await act(() => session.flush());
    expect(saved()).toContain("One two and three four");
  });

  it("is saved when the editor is disposed", async () => {
    const { session, ui, saved } = await open();
    const [id] = session.elements.insert([textBox({ x: 100, y: 100, w: 300, h: 56 }, "One")]) as [string];
    await act(() => session.flush());
    act(() => session.startEditing(id));
    act(() => ui.state.text!.insertText(" words before closing"));

    await act(() => session.dispose());

    expect(saved()).toContain("One words before closing");
  });
});

describe("a table cell that is open", () => {
  const openCell = (view: ReturnType<typeof render>) => {
    // A double click on the middle cell of a 3 x 3 table at (100, 100), 300 by 150.
    fireEvent.doubleClick(view.container.querySelector(".ks-page")!, { clientX: 250, clientY: 175 });
  };

  it("is saved by flush", async () => {
    const { session, ui, view, saved } = await open();
    session.elements.insert([table(3, 3, { x: 100, y: 100, w: 300, h: 150 })]);
    session.select([]);
    await act(() => session.flush());
    openCell(view);
    expect(session.state.cells).not.toBeNull();
    act(() => ui.state.text!.insertText("cell words"));
    expect(saved()).not.toContain("cell words");

    await act(() => session.flush());

    expect(saved()).toContain("cell words");
  });

  it("is saved when the editor is disposed", async () => {
    const { session, ui, view, saved } = await open();
    session.elements.insert([table(3, 3, { x: 100, y: 100, w: 300, h: 150 })]);
    session.select([]);
    await act(() => session.flush());
    openCell(view);
    act(() => ui.state.text!.insertText("cell words at close"));

    await act(() => session.dispose());

    expect(saved()).toContain("cell words at close");
  });
});

/** The words of an element, wherever on the slide it is; a table's cells one after the other. */
const wordsIn = (session: EditorSession, id: string): string => {
  const found = findElement(session.slide.elements, id);
  const line = (paragraphs: { runs: { t: string }[] }[]): string => paragraphs.map((p) => p.runs.map((r) => r.t).join("")).join("\n");
  if (found?.type === "text") return line(found.text.paragraphs);
  return found?.type === "table" ? found.rows.flatMap((row) => row.cells.map((cell) => line(cell.text.paragraphs))).join("|") : "";
};
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe("words typed in a box that stays open", () => {
  /** A slide with one box of words, open, and what types in it. */
  async function openBox() {
    const kit = await open();
    vi.useFakeTimers();
    const [id] = kit.session.elements.insert([textBox({ x: 100, y: 100, w: 300, h: 56 }, "One")]) as [string];
    act(() => kit.session.startEditing(id));
    const editor = () => viewOfHandle(kit.ui.state.text!)!;
    const type = (text: string) => act(() => kit.ui.state.text!.insertText(text));
    return { ...kit, id, editor, type, words: () => wordsIn(kit.session, id) };
  }

  it("are in the deck a moment after the last key, with the box open and the caret where it was", async () => {
    const { session, id, editor, type, words } = await openBox();
    type(" two");
    wait(WRITE_DELAY - 1);
    type(" four");
    act(() => editor().dispatch(editor().state.tr.setSelection(TextSelection.create(editor().state.doc, 8))));
    wait(WRITE_DELAY - 1);
    expect(words(), "the typing has not rested yet").toBe("One");
    wait(1);
    expect(words()).toBe("One two four");
    expect(session.state.editing).toBe(id);
    expect(editor().state.selection.from).toBe(8);
    expect(document.activeElement).toBe(editor().dom);
    type(" three");
    wait(WRITE_DELAY);
    expect(words()).toBe("One two three four");
  });

  it("are one step of undo however often they were written, in the list of steps too", async () => {
    const { session, type, words } = await openBox();
    const steps = session.stepLog.length;
    for (const word of [" two", " three", " four"]) {
      type(word);
      wait(WRITE_DELAY);
    }
    type(" five");
    act(() => session.stopEditing());
    expect(words()).toBe("One two three four five");
    expect(session.stepLog.length).toBe(steps + 1);
    act(() => session.undo());
    expect(words()).toBe("One");
    act(() => session.redo());
    expect(words()).toBe("One two three four five");
  });

  it("are in the deck and in the journal while somebody types on without a pause, still as one step", async () => {
    const { session, editor, type, words } = await openBox();
    const journal = memoryJournal();
    const stop = follow(session, journal);
    const steps = session.stepLog.length;
    for (let i = 0; i < 50; i++) {
      type("a");
      wait(100);
    }
    // Five seconds on: all but the last moments are in both, and nothing moved under the caret.
    expect(words().length).toBeGreaterThan("One".length + 25);
    expect((await journal.read(keyOf(session)))?.text).toContain("a".repeat(25));
    expect(document.activeElement).toBe(editor().dom);
    act(() => session.stopEditing());
    expect(words()).toBe(`One${"a".repeat(50)}`);
    expect(session.stepLog.length).toBe(steps + 1);
    stop();
  });

  it("are left alone while an input method is in the middle of a word", async () => {
    const { editor, type, words } = await openBox();
    fireEvent.compositionStart(editor().dom);
    type("ni");
    wait(WRITE_DELAY * 3);
    expect(words()).toBe("One");
    fireEvent.compositionEnd(editor().dom);
    wait(WRITE_DELAY * 2);
    expect(words()).toBe("Oneni");
  });

  it("leave no step behind when all of them were taken out again", async () => {
    const { session, editor, type, words } = await openBox();
    const steps = session.stepLog.length;
    type(" two");
    wait(WRITE_DELAY);
    fireEvent.keyDown(editor().dom, { key: "z", ctrlKey: true });
    wait(WRITE_DELAY);
    act(() => session.stopEditing());
    expect(words()).toBe("One");
    expect(session.stepLog.position).toBe(steps);
    expect(session.state.undoLabel).toBe("add_elements");
  });

  it("are what the Undo button takes back, the ones typed just now too, and the open box shows it", async () => {
    const { session, editor, type, words } = await openBox();
    type(" two");
    wait(WRITE_DELAY);
    type(" three");
    act(() => session.undo());
    expect(words()).toBe("One");
    expect(editor().dom.textContent).toBe("One");
    act(() => session.redo());
    expect(words()).toBe("One two three");
    expect(editor().dom.textContent).toBe("One two three");
    // What is typed after it is a step of its own.
    type("!");
    act(() => session.stopEditing());
    act(() => session.undo());
    expect(words()).toBe("One two three");
  });

  it("stay in the box when something else about it changes before they are written, from a panel that has the focus", async () => {
    const { session, id, editor, type, words } = await openBox();
    const field = document.createElement("input");
    field.setAttribute("data-ks-keep-focus", "");
    document.body.append(field);
    type(" two");
    act(() => field.focus());
    expect(session.state.editing, "the box is still open").toBe(id);
    act(() => session.elements.patch({ x: 140 }, [id]));
    expect(editor().dom.textContent).toBe("One two");
    type(" three");
    act(() => session.stopEditing());
    expect(words()).toBe("One two three");
    field.remove();
  });

  it("go into their own box when another is made while it is open", async () => {
    const { session, ui, id, type, words } = await openBox();
    type(" two");
    act(() => addTextBoxNow({ session, ui }));
    const other = session.state.editing!;
    expect(other).not.toBe(id);
    type("Other");
    act(() => session.stopEditing());
    expect(words()).toBe("One two");
    expect(wordsIn(session, other)).toBe("Other");
  });

  it("are written in a box that is inside a group", async () => {
    const { session, id, type, words } = await openBox();
    act(() => session.stopEditing());
    const [other] = session.elements.insert([textBox({ x: 100, y: 300, w: 300, h: 56 }, "Two")]) as [string];
    act(() => session.select([id, other]));
    act(() => session.elements.group());
    act(() => session.enterGroup(session.state.selection[0]!, id));
    act(() => session.startEditing(id));
    type(" more");
    act(() => session.stopEditing());
    expect(words()).toBe("One more");
  });

  it("are one step with the letter that opened the box", async () => {
    const { session, type, id, words } = await openBox();
    act(() => session.stopEditing());
    act(() => session.select([id]));
    act(() => void typeIntoSelection(session, { key: "x", ctrlKey: false, metaKey: false, altKey: false }));
    type("yz");
    wait(WRITE_DELAY);
    act(() => session.stopEditing());
    expect(words()).toBe("Onexyz");
    act(() => session.undo());
    expect(words()).toBe("One");
  });
});

describe("a crash while a box is open", () => {
  beforeEach(() => vi.useFakeTimers());

  it("takes a moment's typing at most: the words are in the journal", async () => {
    vi.useRealTimers();
    const { session, ui, view } = await open();
    const opened = session.core.save();
    vi.useFakeTimers();
    const journal = memoryJournal();
    const stop = follow(session, journal);
    const [box, grid] = session.elements.insert([textBox({ x: 500, y: 100, w: 300, h: 56 }, "One"), table(3, 3, { x: 100, y: 100, w: 300, h: 150 })]) as [string, string];
    act(() => session.startEditing(box));
    act(() => ui.state.text!.insertText(" two"));
    wait(WRITE_DELAY);
    fireEvent.doubleClick(view.container.querySelector(".ks-page")!, { clientX: 250, clientY: 175 });
    act(() => ui.state.text!.insertText("in a cell"));
    wait(WRITE_DELAY + JOURNAL_DELAY);

    // The window is gone without a word: neither the box was left nor the deck closed. The deck is opened again from its file.
    const { DeckEngine } = await import("@kasten-slides/wasm");
    const again = new EditorSession(DeckEngine.open(opened), new MemoryHost(), { saveDelay: 60_000 });
    const offer = await detect(again, journal);
    expect(offer && recover(again, offer, journal)).toBe(true);
    again.goTo(session.state.slideId);
    expect(wordsIn(again, box)).toBe("One two");
    expect(wordsIn(again, grid)).toBe("||||in a cell||||");
    stop();
  });
});
