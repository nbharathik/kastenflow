import { describe, expect, it } from "vitest";

import { EditorUi } from "../ui-state.ts";
import { ALL_ROOM, LEAST_SLIDE, SLIM_FILMSTRIP, roomFor } from "./room.ts";

describe("what makes way for the slide in a small editor", () => {
  it("is nothing in a window with room for all", () => {
    expect(roomFor({ width: 1366, height: 640, panel: 320, filmstrip: 208 })).toEqual(ALL_ROOM);
    expect(roomFor({ width: 640, height: 640, filmstrip: 208 })).toEqual(ALL_ROOM);
    // A size that is not known yet asks for nothing.
    expect(roomFor({ width: 0, height: 0, panel: 320, filmstrip: 208 })).toEqual(ALL_ROOM);
  });

  it("is a slim filmstrip first, then none, and then the panel lies over the slide", () => {
    expect(roomFor({ width: 900, panel: 320, filmstrip: 208 })).toEqual({ ...ALL_ROOM, slimFilmstrip: true });
    expect(roomFor({ width: 800, panel: 320, filmstrip: 208 })).toEqual({ ...ALL_ROOM, foldFilmstrip: true });
    expect(roomFor({ width: 650, panel: 320, filmstrip: 208 })).toEqual({ ...ALL_ROOM, foldFilmstrip: true, panelOver: true });
    // What is left is never less than the slide needs.
    for (let width = 600; width < 1600; width += 10) {
      const { foldFilmstrip, slimFilmstrip, panelOver } = roomFor({ width, panel: 320, filmstrip: 208 });
      const strip = foldFilmstrip ? 0 : slimFilmstrip ? SLIM_FILMSTRIP : 208;
      expect(width - (panelOver ? 0 : 320) - strip).toBeGreaterThanOrEqual(LEAST_SLIDE);
    }
  });

  it("is the filmstrip with the panel closed too", () => {
    expect(roomFor({ width: 600, filmstrip: 208 })).toEqual({ ...ALL_ROOM, slimFilmstrip: true });
    expect(roomFor({ width: 500, filmstrip: 208 })).toEqual({ ...ALL_ROOM, foldFilmstrip: true });
  });

  it("is the notes in a low window, whatever its width", () => {
    expect(roomFor({ width: 1366, height: 290, filmstrip: 208 })).toEqual({ ...ALL_ROOM, foldNotes: true });
    expect(roomFor({ width: 1366, height: 420, filmstrip: 208 }).foldNotes).toBe(false);
  });

  it("asking for a folded filmstrip shows it, in the panel's place", () => {
    const ui = new EditorUi();
    ui.openPanel("format");
    ui.setRoom({ ...ALL_ROOM, foldFilmstrip: true });
    ui.toggleFilmstrip();
    expect(ui.state).toMatchObject({ filmstripOpen: true, panel: null });
  });

  it("what is opened by hand while there is little room stays open, and folds again with it", () => {
    const small = { ...ALL_ROOM, foldFilmstrip: true, foldNotes: true };
    const ui = new EditorUi();
    ui.setRoom(small);
    ui.toggleNotes();
    ui.toggleFilmstrip();
    ui.setRoom(small);
    expect(ui.state).toMatchObject({ notesOpen: true, filmstripOpen: true, room: { foldNotes: false, foldFilmstrip: false, slimFilmstrip: true } });
    ui.toggleNotes();
    expect(ui.state).toMatchObject({ notesOpen: true, room: { foldNotes: true, foldFilmstrip: false } });
    // With room for both the hand is forgotten: the next small window folds them.
    ui.setRoom(ALL_ROOM);
    ui.setRoom(small);
    expect(ui.state.room).toEqual(small);
  });
});
