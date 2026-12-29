// The look of the whole deck in one place: the theme dialog, whose changes are one step of undo, and the look of another deck.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { mountDialogs } from "../dialogs/test-kit.tsx";

afterEach(cleanup);

describe("the theme dialog", () => {
  it("draws every slide beside its controls, and follows a change", async () => {
    const kit = await mountDialogs({ dialog: "theme" });
    const preview = screen.getByRole("group", { name: "The whole deck as it looks now" });
    expect(preview.querySelectorAll(".ks-slide")).toHaveLength(kit.session.deck.slides.length);
    fireEvent.click(screen.getByRole("option", { name: "Dark" }));
    await waitFor(() => expect((preview.querySelector(".ks-slide") as HTMLElement).style.background).toContain("rgb"));
    expect(kit.session.deck.theme.name).toBe("Dark");
  });

  it("makes everything changed in it one step of undo: a theme, a colour, the footer and the numbers", async () => {
    const kit = await mountDialogs({ dialog: "theme" });
    const before = kit.session.core.save();
    const undo = screen.getByRole("button", { name: "Undo all changes" }) as HTMLButtonElement;
    expect(undo.disabled).toBe(true);
    fireEvent.click(screen.getByRole("option", { name: "Dark" }));
    fireEvent.click(screen.getByRole("button", { name: "Accent 1" }));
    fireEvent.click(screen.getByLabelText("#ff0000"));
    const footer = screen.getByLabelText("Footer text");
    fireEvent.change(footer, { target: { value: "Draft" } });
    fireEvent.blur(footer);
    fireEvent.click(screen.getByLabelText("Show the slide number"));
    expect(kit.session.deck.present.headerFooter?.footer).toBe("Draft");
    expect(kit.session.deck.theme.colors.accent1).toBe("#ff0000");
    fireEvent.click(undo);
    expect(kit.session.core.save()).toBe(before);
    expect(undo.disabled).toBe(true);
  });
});

describe("the look of another deck", () => {
  it("shows each slide before and after, changes nothing until it is applied, and is one step of undo", async () => {
    const kit = await mountDialogs();
    const other = await newDeck("Autumn", "Dark");
    const text = other.save();
    kit.host.decks = { list: async () => [{ id: "a.deck", title: "Autumn", slides: 1 }, { id: "me.deck", title: "This one", slides: 2 }], read: async () => text };
    kit.host.deckPath = "me.deck";
    const before = kit.session.core.save();
    act(() => kit.ui.openDialog("template-apply"));
    const list = within(await screen.findByRole("listbox", { name: "Decks and templates" }));
    expect(list.getAllByRole("option").map((o) => o.textContent)).toEqual(["Autumn"]);
    fireEvent.click(list.getByRole("option", { name: "Autumn" }));
    const pairs = await screen.findByRole("group", { name: "Each slide before and after" });
    expect(pairs.querySelectorAll(".ks-slide")).toHaveLength(2 * kit.session.deck.slides.length);
    expect(kit.session.core.save()).toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "Apply to this deck" }));
    expect(kit.session.deck.theme.name).toBe("Dark");
    act(() => kit.session.undo());
    expect(kit.session.core.save()).toBe(before);
  });
});
