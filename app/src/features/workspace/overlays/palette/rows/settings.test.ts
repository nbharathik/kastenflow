// Settings in the box: groups and single settings, named or described.

import { describe, expect, it } from "vitest";

import { takeSettingsJump, useSettingsJump } from "../../../views/settings/jump";
import { settingsRows } from "./settings";

const labels = (q: string) => settingsRows(q).map((r) => r.label);

describe("settings in the box", () => {
  it("finds the groups, and opens Settings at one", () => {
    expect(labels("ai prov")[0]).toBe("Settings: AI providers");
    expect(labels("settings short")[0]).toBe("Settings: Keyboard shortcuts");
    expect(settingsRows("x")).toEqual([]);
    // As the row is written: "Settings: Appearance".
    expect(labels("Settings: appear")[0]).toBe("Settings: Appearance");
    settingsRows("backup")[0]!.run("here");
    expect(useSettingsJump.getState().open).toBe(true);
    expect(takeSettingsJump()).toEqual({ group: "backup" });
    expect(takeSettingsJump()).toBeNull();
  });

  it("finds a single setting by its name, with or without the word settings, and opens Settings at its row", () => {
    for (const q of ["settings interface size", "interface size"]) {
      const row = settingsRows(q)[0]!;
      expect([row.label, row.detail]).toEqual(["Interface size", "Appearance"]);
      row.run("here");
      expect(takeSettingsJump()).toEqual({ group: "appearance", row: "appearance.zoom" });
    }
    expect(labels("trash")).toContain("Notes trashed per session");
    // What this app does not draw is not offered.
    expect(labels("embedding model")).toEqual([]);
  });

  it("does not list the settings of a group that is named", () => {
    expect(labels("settings appearance")).toEqual(["Settings: Appearance"]);
  });
});
