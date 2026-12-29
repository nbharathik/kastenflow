// One key to the grid and one to the outline, from the slide or the list of slides, and back to the same slide with the keys on it.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { idsOf, openDeck } from "../filmstrip/test-support.ts";
import { Workspace } from "../SlidesEditor.tsx";

afterEach(cleanup);

async function open() {
  const made = await openDeck({ slides: 6 });
  const { container } = render(<Workspace session={made.session} ui={made.ui} />);
  const stage = () => container.querySelector<HTMLElement>(".ks-stage")!;
  const strip = () => container.querySelector<HTMLElement>(".ks-fs-list")!;
  return { ...made, container, stage, strip, ids: idsOf(made.session) };
}

describe("the keys of the views", () => {
  it("open the grid with G, from the slide and from the list, and the outline with L from the list", async () => {
    const { session, ui, stage, strip } = await open();
    for (const [from, key, view] of [[stage, "g", "grid"], [strip, "g", "grid"], [strip, "l", "outline"]] as const) {
      from().focus();
      fireEvent.keyDown(from(), { key, code: `Key${key.toUpperCase()}` });
      expect(ui.state.view).toBe(view);
      act(() => ui.setView("edit"));
    }
    // On the slide L is the line.
    stage().focus();
    fireEvent.keyDown(stage(), { key: "l", code: "KeyL" });
    expect(ui.state.view).toBe("edit");
    expect(session.state.tool).toBe("line:straight");
  });

  it("come back from the grid to the slide chosen there, with the keys on it", async () => {
    const { session, ui, stage, ids } = await open();
    stage().focus();
    fireEvent.keyDown(stage(), { key: "g", code: "KeyG" });
    const grid = await screen.findByRole("listbox", { name: /slides/i });
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    fireEvent.keyDown(grid, { key: "Enter" });
    expect(ui.state.view).toBe("edit");
    expect(session.state.slideId).toBe(ids[1]);
    await waitFor(() => expect(document.activeElement).toBe(stage()));
  });

  it("H skips the slides picked in the list and takes them back in", async () => {
    const { session, strip } = await open();
    strip().focus();
    fireEvent.keyDown(strip(), { key: "h", code: "KeyH" });
    expect(session.deck.slides[0]!.hidden).toBe(true);
    fireEvent.keyDown(strip(), { key: "h", code: "KeyH" });
    expect(session.deck.slides[0]!.hidden ?? false).toBe(false);
  });
});
