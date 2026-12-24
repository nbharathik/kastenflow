import { describe, expect, it } from "vitest";

import { EditorUi } from "../ui-state.ts";
import { LEAST_SLIDE, roomFor } from "./room.ts";

describe("what makes way for the slide in a narrow editor", () => {
  it("is nothing in a window with room for all, or with the panel closed", () => {
    expect(roomFor(1366, 320, 208)).toEqual({ foldFilmstrip: false, panelOver: false });
    expect(roomFor(640, 0, 208)).toEqual({ foldFilmstrip: false, panelOver: false });
  });

  it("is the filmstrip first, and then the panel lies over the slide", () => {
    expect(roomFor(900, 320, 208)).toEqual({ foldFilmstrip: true, panelOver: false });
    expect(roomFor(650, 320, 208)).toEqual({ foldFilmstrip: true, panelOver: true });
    // What is left is never less than the slide needs.
    for (let width = 600; width < 1600; width += 10) {
      const { foldFilmstrip, panelOver } = roomFor(width, 320, 208);
      expect(width - (panelOver ? 0 : 320) - (foldFilmstrip ? 0 : 208)).toBeGreaterThanOrEqual(LEAST_SLIDE);
    }
  });

  it("asking for a folded filmstrip shows it, in the panel's place", () => {
    const ui = new EditorUi();
    ui.openPanel("format");
    ui.setRoom({ foldFilmstrip: true, panelOver: false });
    ui.toggleFilmstrip();
    expect(ui.state).toMatchObject({ filmstripOpen: true, panel: null });
  });
});
