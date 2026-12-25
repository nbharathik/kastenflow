// A deck whose tab is hidden and shown again, as a host does to keep recent tabs ready (React's <Activity>): it goes on where it was,
// and nothing that was typed waits for the tab to come back.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { undo as undoTyping } from "prosemirror-history";
import { TextSelection } from "prosemirror-state";
import { Activity } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { newDeck } from "../test/engine.ts";
import { viewOfHandle } from "../text/handle.ts";
import { shape } from "./factory.ts";
import { installAuditEnvironment } from "./focus/audit-kit.tsx";
import { MemoryHost } from "./memory-host.ts";
import { addTextBoxNow } from "./quick-add/add.ts";
import { memoryJournal } from "./recovery/journal.ts";
import type { EditorSession } from "./session/session.ts";
import { SlidesEditor } from "./SlidesEditor.tsx";
import type { EditorUi } from "./ui-state.ts";

beforeAll(installAuditEnvironment);
beforeEach(() => localStorage.clear());
afterEach(cleanup);

/** The editor on a new deck, in a tab that can be hidden, shown and closed. */
async function open() {
  const deck = await newDeck("Talk");
  const text = deck.save();
  deck.dispose();
  const host = new MemoryHost();
  host.deckPath = "decks/talk.deck";
  const journal = memoryJournal();
  host.recovery = journal;
  const told: { session: EditorSession | null; ui: EditorUi | null }[] = [];
  /** Counts the times the host says that the deck's pane is in use again. */
  let used = 1;
  const tab = (mode: "visible" | "hidden", closed = false) => (
    <Activity mode={mode}>{closed ? null : <SlidesEditor text={text} host={host} autoFocus focusKey={used} onSession={(session, ui) => told.push({ session, ui })} />}</Activity>
  );
  const view = render(tab("visible"));
  await waitFor(() => expect(view.container.querySelector(".ks-stage")).not.toBeNull(), { timeout: 30_000 });
  await act(async () => {});
  const go = async (mode: "visible" | "hidden", closed = false) => {
    view.rerender(tab(mode, closed));
    // A browser takes the focus from a place that is hidden.
    if (mode === "hidden") act(() => (document.activeElement as HTMLElement).blur());
    await act(async () => {});
  };
  const useAgain = () => {
    used += 1;
    return go("visible");
  };
  return { session: told[0]!.session!, ui: told[0]!.ui!, told, host, journal, go, useAgain, container: view.container };
}

// The notes are open here: several of these are about the words in them.
beforeEach(() => localStorage.setItem("ks-notes-open", "1"));

describe("a deck in a tab that is hidden and shown again", () => {
  it("goes on with the same deck: the slide, what is selected, and an undo that works", async () => {
    const { session, told, go, container } = await open();
    act(() => session.slides.add({ layout: "blank" }));
    let id = "";
    act(() => void ([id] = session.elements.insert([shape("rect", { x: 100, y: 100, w: 200, h: 100 })]) as [string]));
    const slide = session.state.slideId;

    await go("hidden");
    await go("visible");

    expect(told, "nothing was opened anew").toHaveLength(1);
    expect(session.state).toMatchObject({ slideId: slide, selection: [id], canUndo: true });
    expect(container.querySelector(`[data-el="${id}"]`), "the slide is drawn").not.toBeNull();
    act(() => session.undo());
    expect(session.slide.elements.map((element) => element.id)).not.toContain(id);
  });

  it("gives the keys back to the speaker notes, not to the slide, with the caret where it was", async () => {
    const { session, go, container } = await open();
    const notes = () => container.querySelector<HTMLElement>(".ks-notes-text")!;
    act(() => {
      notes().focus();
      notes().innerHTML = "<p>Note words</p>";
      fireEvent.input(notes());
    });
    document.getSelection()!.collapse(notes().querySelector("p")!.firstChild, 4);
    const words = notes().querySelector("p");
    await go("hidden");
    expect(session.slide.notes).toBe("Note words");
    await go("visible");
    expect(document.activeElement).toBe(notes());
    expect(notes().querySelector("p"), "the words were not put in anew").toBe(words);
    const { anchorNode, anchorOffset } = document.getSelection()!;
    expect([anchorNode, anchorOffset]).toEqual([words!.firstChild, 4]);
  });

  it("gives the keys to the slide when nothing in the editor had them", async () => {
    const { go, container } = await open();
    act(() => (document.activeElement as HTMLElement).blur());
    await go("hidden");
    await go("visible");
    expect(document.activeElement).toBe(container.querySelector(".ks-stage"));
  });

  it("gives the keys to the text box left open, not to the slide, when its pane is in use again", async () => {
    const { session, ui, useAgain } = await open();
    act(() => session.slides.add({ layout: "blank" }));
    act(() => addTextBoxNow({ session, ui }));
    const view = viewOfHandle(ui.state.text!)!;
    // A press on a tab of the other pane takes the focus, and leaves the box as it is.
    const tabs = document.createElement("button");
    tabs.dataset["ksKeepFocus"] = "";
    document.body.append(tabs);
    act(() => tabs.focus());
    expect(session.state.editing).not.toBeNull();
    await useAgain();
    expect(view.hasFocus()).toBe(true);
    tabs.remove();
  });

  it("keeps an open text box open, with its caret, what is selected in it and its own undo", async () => {
    const { session, ui, go } = await open();
    act(() => session.slides.add({ layout: "blank" }));
    act(() => addTextBoxNow({ session, ui }));
    const id = session.state.editing!;
    act(() => ui.state.text!.insertText("One two"));
    act(() => ui.state.text!.toggleBold());
    act(() => ui.state.text!.insertText(" three"));
    const view = viewOfHandle(ui.state.text!)!;
    act(() => view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 4))));

    await go("hidden");
    expect(session.state.editing).toBe(id);
    await go("visible");

    expect(session.state.editing).toBe(id);
    expect(viewOfHandle(ui.state.text!)).toBe(view);
    expect(view.hasFocus()).toBe(true);
    expect(ui.state.text!.selectedText()).toBe("One");
    act(() => ui.state.text!.insertText("Four"));
    expect(view.dom.textContent).toBe("Four two three");
    act(() => void undoTyping(view.state, view.dispatch));
    act(() => void undoTyping(view.state, view.dispatch));
    expect(view.dom.textContent, "a step from before the tab was hidden").not.toContain("three");
    // Left for real, it closes as ever.
    act(() => view.dom.blur());
    expect(session.state.editing).toBeNull();
  });

  it("writes what waits to be saved as it is hidden, the words in an open box too", async () => {
    const { session, ui, host, go } = await open();
    act(() => session.slides.add({ layout: "blank" }));
    act(() => addTextBoxNow({ session, ui }));
    act(() => ui.state.text!.insertText("Half a sentence"));
    await go("hidden");
    expect(host.saved).toContain("Half a sentence");
    await go("visible");
    expect(screen.getAllByText("Half a sentence").length).toBeGreaterThan(0);
  });

  it("keeps an edit that could not be saved, without offering it as one that was lost, and saves it later", async () => {
    const { session, host, journal, go } = await open();
    const save = vi.spyOn(host, "save").mockRejectedValue(new Error("The disk is full"));
    act(() => session.slides.add({ layout: "blank" }));
    await go("hidden");
    expect(session.state.saving.status).toBe("error");
    await waitFor(() => expect(journal.entries.size, "a crash now would not lose it").toBe(1));
    await go("visible");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(session.deck.slides).toHaveLength(2);
    save.mockRestore();
    await act(() => session.flush());
    expect(JSON.parse(host.saved!).slides).toHaveLength(2);
    expect(journal.entries.size).toBe(0);
  });

  it("is saved, then freed, once, when the hidden tab is closed", async () => {
    const { session, host, told, go } = await open();
    await go("hidden");
    // An edit from outside the view, with nothing shown: a script, or an assistant that was still at work.
    act(() => session.slides.add({ layout: "blank" }));
    const freed = vi.spyOn(session.core, "dispose");
    await go("hidden", true);
    expect(told.at(-1)).toEqual({ session: null, ui: null });
    expect(told).toHaveLength(2);
    expect(JSON.parse(host.saved!).slides).toHaveLength(2);
    expect(freed).toHaveBeenCalledTimes(1);
  });
});
