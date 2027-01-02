import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { COMMANDS, showCombo } from "../commands/index.ts";
import { shortcutGroups } from "./ShortcutsDialog.tsx";
import { mountDialogs } from "./test-kit.tsx";

afterEach(cleanup);

describe("Keyboard shortcuts", () => {
  it("lists every command that has keys, once, with its keys as they read on this system", async () => {
    await mountDialogs({ dialog: "shortcuts" });
    const withKeys = [...COMMANDS.values()].filter((c) => c.keys && c.keys.length > 0);
    expect(withKeys.length).toBeGreaterThan(30);
    // The keys of a show are the show's own list, in a section after these (see master-presenting.test.tsx).
    const rows = [...document.querySelectorAll('.ks-dg-keys-group:not([aria-label="Presenting"]) li')];
    // One more: Alt+F10, which the bar at what is picked listens for itself.
    expect(rows).toHaveLength(withKeys.length + 1);
    expect(rows.filter((r) => r.textContent?.includes("Go to the bar at what is picked")).map((r) => r.querySelector("kbd")?.textContent)).toEqual(["Alt+F10"]);
    for (const command of withKeys) {
      const row = rows.find((r) => r.querySelector(".ks-dg-keys-label")?.textContent === command.label && [...r.querySelectorAll("kbd")].map((k) => k.textContent).join("|") === command.keys?.filter((k) => !k.includes("≠") && !k.includes("–")).map((k) => showCombo(k)).join("|"));
      expect(row, `${command.id} (${command.label})`).toBeTruthy();
    }
  });

  it("does not list a command that has no keys", async () => {
    await mountDialogs({ dialog: "shortcuts" });
    expect(screen.queryByText("Triangle")).toBeNull();
    expect(screen.queryByText("Bring to front")).not.toBeNull();
    expect(screen.queryByText("Group")).not.toBeNull();
    expect(screen.queryByText("Rotate clockwise 90°")).toBeNull();
  });

  it("groups them by the start of the id, in a set order", async () => {
    await mountDialogs({ dialog: "shortcuts" });
    const areas = [...document.querySelectorAll(".ks-dg-keys-area")].map((h) => h.textContent);
    expect(areas).toEqual(["Edit", "Text", "Slides", "Steps", "Arrange", "Parts", "Charts", "View", "Embedded page", "File", "Insert", "Help", "Presenting"]);
    expect(within(screen.getByRole("region", { name: "Slides" })).getByText("New slide")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Text" })).getByText("Bold")).toBeTruthy();
    const groups = shortcutGroups();
    expect(groups.flatMap((g) => g.rows).length).toBe([...COMMANDS.values()].filter((c) => c.keys?.length).length + 1);
  });

  it("narrows the list by name as it is typed, and hides an area with nothing left", async () => {
    await mountDialogs({ dialog: "shortcuts" });
    fireEvent.change(screen.getByLabelText("Search shortcuts"), { target: { value: "  ALIGN " } });
    const labels = [...document.querySelectorAll(".ks-dg-keys-label")].map((l) => l.textContent);
    expect(labels.length).toBeGreaterThan(2);
    expect(labels.every((l) => /align/i.test(l ?? ""))).toBe(true);
    expect([...document.querySelectorAll(".ks-dg-keys-area")].map((h) => h.textContent)).toEqual(["Text"]);
    fireEvent.change(screen.getByLabelText("Search shortcuts"), { target: { value: "no such thing" } });
    expect(screen.getByText("No shortcut has that name.")).toBeTruthy();
    expect(document.querySelectorAll(".ks-dg-keys-group")).toHaveLength(0);
  });

  it("lists the keys that add things to the slide, each with its command", async () => {
    await mountDialogs({ dialog: "shortcuts" });
    const insert = within(screen.getByRole("region", { name: "Insert" }));
    for (const [label, key] of [
      ["Text box", "T"],
      ["Rectangle", "R"],
      ["Oval", "O"],
      ["Line", "L"],
      ["Arrow", "A"],
      ["Image from the gallery…", "I"],
    ] as const) {
      const row = insert.getByText(label).closest("li");
      expect(row, label).toBeTruthy();
      expect([...(row?.querySelectorAll("kbd") ?? [])].map((k) => k.textContent), label).toEqual([key]);
    }
  });

  it("says in one line how a block is moved, with the sizes the arrow keys really nudge by", async () => {
    await mountDialogs({ dialog: "shortcuts" });
    expect(screen.getByText("Drag the move handle to move a block; hold Alt to leave a copy; arrow keys nudge by 1, Shift+arrow by 10")).toBeTruthy();
    // It stays when the list is narrowed to nothing.
    fireEvent.change(screen.getByLabelText("Search shortcuts"), { target: { value: "no such thing" } });
    expect(screen.getByText(/Drag the move handle/)).toBeTruthy();
  });

  it("shows keys with an alternative side by side", async () => {
    await mountDialogs({ dialog: "shortcuts" });
    const redo = [...document.querySelectorAll(".ks-dg-keys-group li")].find((r) => r.textContent?.startsWith("Redo"));
    expect([...(redo?.querySelectorAll("kbd") ?? [])].map((k) => k.textContent)).toEqual([showCombo("Mod+Shift+Z"), showCombo("Mod+Y")]);
    expect(redo?.querySelector(".ks-dg-or")?.textContent).toBe("or");
  });
});
