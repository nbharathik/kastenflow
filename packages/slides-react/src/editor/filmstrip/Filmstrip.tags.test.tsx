import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { runCommand } from "../commands/index.ts";
import { rows, setup } from "./list-support.tsx";
import { idsOf } from "./test-support.ts";

afterEach(cleanup);

describe("slide tags", () => {
  it("tags the picked slides, lists only a tag's slides, and takes a tag away", async () => {
    const { session, ui } = await setup({ slides: 4 });
    const ids = idsOf(session);
    act(() => session.selectSlides([ids[1]!, ids[3]!], ids[1]));
    // The first tag is asked for from the menu of the slides; until there is one the list has no bar for them.
    expect(screen.queryByRole("toolbar", { name: "Slide tags" })).toBeNull();
    await act(async () => runCommand("slide.tag", { session, ui }));
    const field = screen.getByRole("textbox", { name: "New tag for the picked slides" });
    fireEvent.change(field, { target: { value: "Pricing" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(session.deck.slides.filter((s) => s.tags?.includes("Pricing")).map((s) => s.id)).toEqual([ids[1], ids[3]]);

    fireEvent.click(screen.getByRole("button", { name: /^Pricing/ }));
    expect(rows()).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(rows()).toHaveLength(4);

    fireEvent.click(screen.getByRole("button", { name: "Take Pricing from the picked slides" }));
    expect(session.deck.slides.some((s) => s.tags?.length)).toBe(false);
    expect(screen.queryByRole("button", { name: "All" })).toBeNull();
  });

  it("shows a slide added while a tag is picked, rather than hiding it from the list", async () => {
    const { session, ui } = await setup({ slides: 3 });
    const ids = idsOf(session);
    act(() => session.selectSlides([ids[1]!], ids[1]));
    // The first tag is asked for from the menu of the slides; until there is one the list has no bar for them.
    expect(screen.queryByRole("toolbar", { name: "Slide tags" })).toBeNull();
    await act(async () => runCommand("slide.tag", { session, ui }));
    const field = screen.getByRole("textbox", { name: "New tag for the picked slides" });
    fireEvent.change(field, { target: { value: "Pricing" } });
    fireEvent.keyDown(field, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: /^Pricing/ }));
    expect(rows()).toHaveLength(1);
    // Enter in the list adds a slide after the shown one; it has no tag, and must not vanish.
    fireEvent.keyDown(screen.getByRole("listbox", { name: "Slides" }), { key: "Enter" });
    expect(session.deck.slides).toHaveLength(4);
    expect(rows()).toHaveLength(4);
    expect(screen.getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("archives a copy for reference and keeps the slide in place", async () => {
    const { session, ui } = await setup({ slides: 3 });
    const ids = idsOf(session);
    act(() => session.selectSlides([ids[1]!], ids[1]));
    await act(async () => runCommand("slide.archive-copy", { session, ui }));
    expect(idsOf(session)).toEqual(ids);
    expect(session.deck.archive).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Archived (1)" })).toBeTruthy();
  });
});
