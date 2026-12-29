import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { type Kit, edit, mount } from "../panels/format/test-kit.tsx";
import { themeChoices } from "../panels/format/themes.ts";
import { colorSets, contrast } from "../panels/themes/color-sets.ts";
import { Draft } from "./draft.ts";
import { layoutLook, themeLook } from "./looks.ts";
import { LEAVE_MS, REST_MS } from "./trier.ts";
import { tryingOf } from "./tried.ts";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const listed = (name: string) => within(screen.getByRole("listbox", { name }));
const card = (name: string) => listed("Themes").getByRole("option", { name });
const tried = (kit: Kit) => tryingOf(kit.session).get();
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
/** All a trial must leave alone: the deck, its undo, and what waits to be saved. */
const facts = ({ session }: Kit) => {
  const { deck, revision, canUndo, canRedo, undoLabel, saving } = session.state;
  return { deck, text: session.core.save(), revision, canUndo, canRedo, undoLabel, saving, steps: session.stepLog.length };
};

async function panel(): Promise<Kit> {
  const kit = await mount({ panel: "themes" });
  act(() => {
    kit.session.slides.add({ layout: "title-body", content: { title: "Hello", body: "Words" } });
  });
  await waitFor(() => expect(screen.getByRole("listbox", { name: "Colours" }).children).toHaveLength(3));
  vi.useFakeTimers();
  return kit;
}

describe("trying a look on the slide", () => {
  it("shows a theme under the pointer after a moment, the next at once, and changes nothing", async () => {
    const kit = await panel();
    const before = facts(kit);
    fireEvent.pointerEnter(card("Classic"));
    expect(tried(kit)).toBeNull();
    wait(REST_MS);
    expect(tried(kit)?.theme.name).toBe("Classic");
    expect(tried(kit)?.slides.map((slide) => slide.id)).toEqual([kit.session.slide.id]);
    fireEvent.pointerEnter(card("Bold"));
    expect(tried(kit)?.theme.name).toBe("Bold");
    // Back to the first: each is worked out from the deck, not from the one before it.
    const again = tried(kit);
    fireEvent.pointerEnter(card("Classic"));
    fireEvent.pointerEnter(card("Bold"));
    expect(tried(kit)).toBe(again);
    fireEvent.pointerLeave(screen.getByRole("listbox", { name: "Themes" }));
    expect(tried(kit)?.theme.name).toBe("Bold");
    wait(LEAVE_MS);
    expect(tried(kit)).toBeNull();
    expect(facts(kit)).toEqual(before);
    expect(facts(kit).deck).toBe(before.deck);
  });

  it("tries what the arrows reach and says so, puts it back on Escape, and keeps it on Enter as one step", async () => {
    const kit = await panel();
    const before = facts(kit);
    const first = card("Light");
    act(() => first.focus());
    expect(tried(kit)).toBeNull();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(tried(kit)?.theme.name).toBe("Classic");
    expect(screen.getByText("Trying Classic")).toBeTruthy();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(tried(kit)).toBeNull();
    expect(screen.queryByText("Trying Classic")).toBeNull();
    expect(kit.ui.state.panel).toBe("themes");
    expect(facts(kit)).toEqual(before);

    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(tried(kit)?.theme.name).toBe("Classic Dark");
    // Enter on a button is a click.
    fireEvent.click(document.activeElement!);
    expect(tried(kit)).toBeNull();
    expect(kit.session.deck.theme.name).toBe("Classic Dark");
    expect(kit.session.state.revision).toBe(before.revision + 1);
    edit(() => kit.session.undo());
    expect(kit.session.core.save()).toBe(before.text);
  });

  it("puts the slide back when the focus goes, another slide is shown, the deck changes or the panel closes", async () => {
    const kit = await panel();
    const start = () => {
      act(() => card("Light").focus());
      fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
      expect(tried(kit)).not.toBeNull();
    };
    start();
    act(() => (document.activeElement as HTMLElement).blur());
    expect(tried(kit)).toBeNull();
    start();
    edit(() => kit.session.goBy(-1));
    expect(tried(kit)).toBeNull();
    start();
    edit(() => kit.session.slides.setTitle("Another name"));
    expect(tried(kit)).toBeNull();
    start();
    edit(() => kit.ui.openPanel(null));
    expect(tried(kit)).toBeNull();
  });

  it("shows what was picked, not the option that came under a pointer that did not move", async () => {
    const kit = await panel();
    fireEvent.pointerEnter(card("Classic"), { clientX: 40, clientY: 40 });
    wait(REST_MS);
    edit(() => kit.session.slides.setTitle("The deck changed under the pointer"));
    fireEvent.pointerEnter(card("Bold"), { clientX: 40, clientY: 40 });
    wait(REST_MS);
    expect(tried(kit)).toBeNull();
    fireEvent.pointerEnter(card("Bold"), { clientX: 41, clientY: 40 });
    wait(REST_MS);
    expect(tried(kit)?.theme.name).toBe("Bold");
  });

  it("tries nothing over an open text box", async () => {
    const kit = await panel();
    edit(() => kit.session.startEditing(kit.session.slide.elements[0]!.id));
    fireEvent.pointerEnter(card("Bold"));
    wait(REST_MS * 2);
    expect(tried(kit)).toBeNull();
  });

  it("knows when a look moves things, so that the frames over the slide step aside", async () => {
    const kit = await panel();
    const draft = new Draft(kit.session);
    expect(draft.of(layoutLook(kit.session, "two-columns")!)?.moved).toBe(true);
    expect(draft.of({ name: "Red", operations: [["edit_theme", { patch: { colors: { accent1: "#aa0000" } } }]] })?.moved).toBe(false);
    expect(draft.of({ name: "None", operations: [["apply_theme", { name: "No such theme" }]] })).toBeNull();
    expect(draft.of(themeLook("Classic"))?.theme.name).toBe("Classic");
    draft.dispose();
  });
});

describe("the sets of colours of a theme", () => {
  it("are its own and two others, and every word can be read in the others", async () => {
    await panel();
    const choices = themeChoices();
    for (const own of choices) {
      const [first, ...others] = colorSets(choices, own);
      expect(first?.name).toBe(own.name);
      expect(others).toHaveLength(2);
      for (const { colors } of others) {
        for (const ink of [colors.text1, colors.text2, colors.accent1]) {
          for (const paper of [colors.bg1, colors.bg2]) expect(contrast(ink, paper)).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("are tried like a theme and picked as one step, which keeps the theme", async () => {
    const kit = await panel();
    const before = facts(kit);
    const other = listed("Colours").getAllByRole("option")[1]!;
    fireEvent.pointerEnter(other);
    wait(REST_MS);
    const colors = tried(kit)?.theme.colors;
    expect(colors?.accent1).not.toBe(before.deck.theme.colors.accent1);
    expect(facts(kit)).toEqual(before);
    fireEvent.click(other);
    expect(tried(kit)).toBeNull();
    expect(kit.session.deck.theme).toEqual({ ...before.deck.theme, colors });
    expect(kit.session.state.revision).toBe(before.revision + 1);
    expect(listed("Colours").getAllByRole("option")[1]!.getAttribute("aria-selected")).toBe("true");
    edit(() => kit.session.undo());
    expect(kit.session.core.save()).toBe(before.text);
  });
});
