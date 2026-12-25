import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { EditorUi } from "../ui-state.ts";
import { ALL_ROOM, FOLDED_FILMSTRIP, LEAST_SLIDE, LOW, NARROW_FILMSTRIP, filmstripShown, mostOver, notesShown, roomFor } from "./room.ts";

const PANEL = 250;
const STRIP = 176;
const all = (width: number, height = 700, panel = 0) => roomFor({ width, height, panel, filmstrip: STRIP });

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe("what makes way for the slide", () => {
  it("is nothing where there is room for all, or where there is no size yet", () => {
    expect(all(1366, 640, PANEL)).toEqual(ALL_ROOM);
    expect(all(1920, 900, 400)).toEqual(ALL_ROOM);
    expect(all(640)).toEqual(ALL_ROOM);
    expect(all(0, 0, PANEL)).toEqual(ALL_ROOM);
  });

  it("is the notes in a low window, at any width", () => {
    expect(roomFor({ width: 1366, height: LOW - 1 }).foldNotes).toBe(true);
    expect(roomFor({ width: 1366, height: LOW }).foldNotes).toBe(false);
    // A laptop at 200%: 683 by 384, less the two bars.
    expect(all(683, 304)).toEqual({ ...ALL_ROOM, foldNotes: true });
  });

  it("is the filmstrip in a narrow one, which narrows and then folds, and then the panel lies over the slide", () => {
    expect(all(840, 700, PANEL)).toEqual({ ...ALL_ROOM, filmstripWidth: NARROW_FILMSTRIP });
    expect(all(683, 304, PANEL)).toEqual({ foldNotes: true, filmstripWidth: NARROW_FILMSTRIP, foldFilmstrip: true, panelOver: false });
    expect(all(600, 700, PANEL)).toMatchObject({ foldFilmstrip: true, panelOver: true });
    // With nothing open at the right it goes too, once there is no room for it.
    expect(all(560)).toMatchObject({ filmstripWidth: NARROW_FILMSTRIP, foldFilmstrip: false });
    expect(all(500)).toMatchObject({ foldFilmstrip: true, panelOver: false });
  });

  it("leaves the slide half the room at every width, whatever is open", () => {
    for (const panel of [0, PANEL, 400, 640]) {
      for (let width = 480; width <= 1000; width += 1) {
        const room = all(width, 700, panel);
        const strip = room.foldFilmstrip ? FOLDED_FILMSTRIP : (room.filmstripWidth ?? STRIP);
        const left = width - (room.panelOver ? 0 : panel) - strip;
        expect(left, `${width} wide with a panel of ${panel}`).toBeGreaterThanOrEqual(Math.min(width - FOLDED_FILMSTRIP, Math.max(LEAST_SLIDE, width / 2)) - (room.panelOver ? 0 : FOLDED_FILMSTRIP));
        expect(mostOver(width)).toBeLessThanOrEqual(Math.max(width / 2, 264));
      }
    }
  });

  it("does not make a filmstrip wider that is narrower already, and takes the images drawer into account", () => {
    expect(roomFor({ width: 520, height: 700, filmstrip: 120 })).toEqual(ALL_ROOM);
    expect(roomFor({ width: 900, height: 700, filmstrip: STRIP, gallery: 400 })).toMatchObject({ foldFilmstrip: true, panelOver: false });
  });
});

describe("what was folded for want of room", () => {
  const folded = { foldNotes: true, filmstripWidth: NARROW_FILMSTRIP, foldFilmstrip: true, panelOver: false };

  it("comes back by itself, as the person had it", () => {
    const ui = new EditorUi();
    ui.toggleNotes();
    ui.setRoom(ALL_ROOM);
    ui.setRoom(folded);
    expect([notesShown(ui.state), filmstripShown(ui.state)]).toEqual([false, false]);
    ui.setRoom(ALL_ROOM);
    expect([notesShown(ui.state), filmstripShown(ui.state)]).toEqual([true, true]);
  });

  it("is shown when it is asked for, the filmstrip in the place of what is open at the right", () => {
    const ui = new EditorUi();
    ui.openPanel("format");
    ui.setRoom(folded);
    ui.toggleFilmstrip();
    expect(ui.state).toMatchObject({ filmstripOpen: true, panel: null });
    ui.toggleNotes();
    // Still too small: what was asked for stays.
    ui.setRoom({ ...folded });
    expect([notesShown(ui.state), filmstripShown(ui.state)]).toEqual([true, true]);
    // The last one asked for wins.
    ui.openDock("ai");
    expect(filmstripShown(ui.state)).toBe(false);
  });

  it("is folded again by the next small window, once there was room for it", () => {
    const ui = new EditorUi();
    ui.setRoom(folded);
    ui.toggleNotes();
    ui.toggleFilmstrip();
    // The filmstrip that was asked for is the slim one.
    expect(ui.state.room.filmstripWidth).toBe(NARROW_FILMSTRIP);
    ui.setRoom(ALL_ROOM);
    ui.setRoom(folded);
    expect([ui.state.notesOpen, ui.state.filmstripOpen]).toEqual([true, true]);
    expect([notesShown(ui.state), filmstripShown(ui.state)]).toEqual([false, false]);
  });

  it("stays put away when the person puts it away", () => {
    const ui = new EditorUi();
    ui.setRoom(folded);
    ui.toggleNotes();
    ui.toggleNotes();
    ui.toggleFilmstrip();
    ui.toggleFilmstrip();
    ui.setRoom(ALL_ROOM);
    expect([notesShown(ui.state), filmstripShown(ui.state)]).toEqual([false, false]);
  });
});

describe("the place at the right", () => {
  it("holds one thing at a time, the last one asked for", () => {
    const ui = new EditorUi();
    ui.openPanel("comments");
    ui.openDock("ai");
    expect(ui.state).toMatchObject({ panel: null, dock: "ai" });
    ui.togglePanel("format");
    expect(ui.state).toMatchObject({ panel: "format", dock: null });
    ui.toggleDock("notes");
    expect(ui.state).toMatchObject({ panel: null, dock: "notes" });
    // Closing the one that is not open leaves the one that is.
    ui.openPanel(null);
    expect(ui.state.dock).toBe("notes");
    ui.toggleDock("notes");
    expect(ui.state).toMatchObject({ panel: null, dock: null });
  });
});

describe("whether the notes start open", () => {
  it("is folded for a new person, as they were left otherwise, and open for whoever had set their height before that was kept", () => {
    expect(new EditorUi().state.notesOpen).toBe(false);
    localStorage.setItem("ks-notes-height", "150");
    const ui = new EditorUi();
    expect(ui.state.notesOpen).toBe(true);
    ui.toggleNotes();
    expect(new EditorUi().state.notesOpen).toBe(false);
  });
});
