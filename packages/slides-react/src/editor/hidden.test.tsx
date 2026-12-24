// A deck whose tab is hidden and shown again, as a host does to keep recent tabs ready (React's <Activity>): it goes on where it was,
// and nothing that was typed waits for the tab to come back.

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { newDeck } from "../test/engine.ts";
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
  const tab = (mode: "visible" | "hidden", closed = false) => (
    <Activity mode={mode}>{closed ? null : <SlidesEditor text={text} host={host} onSession={(session, ui) => told.push({ session, ui })} />}</Activity>
  );
  const view = render(tab("visible"));
  await waitFor(() => expect(view.container.querySelector(".ks-stage")).not.toBeNull(), { timeout: 30_000 });
  await act(async () => {});
  const go = async (mode: "visible" | "hidden", closed = false) => {
    view.rerender(tab(mode, closed));
    await act(async () => {});
  };
  return { session: told[0]!.session!, ui: told[0]!.ui!, told, host, journal, go, container: view.container };
}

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
