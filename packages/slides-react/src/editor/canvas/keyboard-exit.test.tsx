// A keyboard user can leave the slide: F6 and Shift+F6 move between the regions of the editor, Escape with nothing selected goes to the
// filmstrip, and Tab still cycles the objects (and says which one it reached).

import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { shortcutGroups } from "../dialogs/ShortcutsDialog.tsx";
import { shape, textBox } from "../factory.ts";
import { openDeck } from "../filmstrip/test-support.ts";
import { Workspace } from "../SlidesEditor.tsx";

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
});

async function open() {
  const made = await openDeck({ slides: 2 });
  made.session.slides.add({ layout: "blank" });
  const ids = made.session.elements.insert([shape("rect", { x: 10, y: 10, w: 80, h: 60 }), textBox({ x: 120, y: 10, w: 200, h: 60 }, "Quarterly results"), shape("ellipse", { x: 10, y: 120, w: 80, h: 60 })]) as string[];
  made.session.select([]);
  const view = render(<Workspace session={made.session} ui={made.ui} />);
  const root = view.container;
  const stage = root.querySelector<HTMLElement>(".ks-stage")!;
  const list = () => root.querySelector<HTMLElement>(".ks-fs-list");
  const notes = () => root.querySelector<HTMLElement>(".ks-notes-text");
  const live = () => root.querySelector<HTMLElement>(".ks-stage [aria-live='polite']");
  act(() => stage.focus());
  return { ...made, ...view, ids, stage, list, notes, live };
}

const press = (target: Element, key: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(target, { key, code: key, ...init });

describe("F6 and Shift+F6 from the slide", () => {
  it("F6 moves the focus to the notes and Shift+F6 to the current slide of the filmstrip", async () => {
    const { stage, list, notes, ui } = await open();
    act(() => void (ui.state.notesOpen || ui.toggleNotes()));
    act(() => stage.focus());
    press(stage, "F6");
    expect(document.activeElement).toBe(notes());
    act(() => stage.focus());
    press(stage, "F6", { shiftKey: true });
    expect(document.activeElement).toBe(list());
    expect(list()?.getAttribute("aria-activedescendant")).toBeTruthy();
  });

  it("works on from the notes field, where a person would otherwise be stuck, and wraps round the ends", async () => {
    const { stage, list, notes, ui } = await open();
    act(() => void (ui.state.notesOpen || ui.toggleNotes()));
    act(() => ui.openPanel(null));
    act(() => stage.focus());
    press(stage, "F6");
    expect(document.activeElement).toBe(notes());
    // No side panel is shown: the next region after the notes is the toolbar.
    press(notes()!, "F6");
    expect(document.activeElement?.closest(".ks-toolbar")).not.toBeNull();
    press(document.activeElement!, "F6");
    expect(document.activeElement).toBe(list());
    press(list()!, "F6", { shiftKey: true });
    expect(document.activeElement?.closest(".ks-toolbar")).not.toBeNull();
  });

  it("stops at the line the notes are folded to, and at the panel or the assistant at the right", async () => {
    const { stage, ui, container } = await open();
    act(() => void (ui.state.notesOpen && ui.toggleNotes()));
    act(() => ui.openPanel("comments"));
    act(() => stage.focus());
    press(stage, "F6");
    expect(document.activeElement).toBe(container.querySelector(".ks-notes-line"));
    press(document.activeElement!, "F6");
    expect(document.activeElement).toBe(container.querySelector(".ks-sp-name"));
    act(() => ui.openDock("ai"));
    act(() => stage.focus());
    press(stage, "F6");
    press(document.activeElement!, "F6");
    expect(document.activeElement?.closest(".ks-dock")).not.toBeNull();
  });

  it("does not fire while a text box is being written in", async () => {
    const { session, ids, stage, notes } = await open();
    act(() => session.startEditing(ids[1]!));
    press(stage, "F6");
    expect(document.activeElement).not.toBe(notes());
    expect(session.state.editing).toBe(ids[1]);
  });
});

describe("Escape on the slide", () => {
  it("with nothing selected, moves the focus to the filmstrip", async () => {
    const { stage, list } = await open();
    press(stage, "Escape");
    expect(document.activeElement).toBe(list());
  });

  it("clears a selection first and keeps the focus on the slide", async () => {
    const { session, ids, stage, list } = await open();
    act(() => session.select([ids[0]!]));
    press(stage, "Escape");
    expect(session.state.selection).toEqual([]);
    expect(document.activeElement).toBe(stage);
    press(stage, "Escape");
    expect(document.activeElement).toBe(list());
  });

  it("is left for full screen to use when the editor is in full screen", async () => {
    const { ui, stage } = await open();
    act(() => ui.setFullScreen(true));
    press(stage, "Escape");
    expect(document.activeElement).toBe(stage);
  });
});

describe("the keyboard help", () => {
  it("lists F6 and Shift+F6", () => {
    const combos = shortcutGroups().flatMap((group) => group.rows.flatMap((row) => row.combos));
    expect(combos).toContain("F6");
    expect(combos).toContain("Shift+F6");
  });
});

describe("Tab on the slide", () => {
  it("still cycles the selection, keeps the focus on the slide and says where it got to", async () => {
    const { session, ids, stage, live } = await open();
    act(() => session.select([ids[0]!]));
    press(stage, "Tab");
    expect(session.state.selection).toEqual([ids[1]]);
    expect(document.activeElement).toBe(stage);
    expect(live()?.textContent).toBe("Text box 2 of 3: Quarterly results");
    press(stage, "Tab", { shiftKey: true });
    expect(session.state.selection).toEqual([ids[0]]);
    expect(live()?.textContent).toBe("Shape 1 of 3");
  });
});
