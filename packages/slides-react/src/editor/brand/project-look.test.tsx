// The look the decks of a project share: chosen from a deck, taken by a new one, and offered (never put) on one that follows it.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import type { BrandScope } from "./brand-host.ts";
import { applyBrandToNewDeck, kitText, markOf, parseKit } from "./brand.ts";
import { followedMark } from "./following.ts";
import { NewLookBar } from "./NewLookBar.tsx";
import { projectKit, shareLook } from "./project-look.ts";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

/** A place that keeps the kit of the project "Talks". */
function project() {
  const kept: { text: string | null; scope: BrandScope } = { text: null, scope: "project" };
  const open = async (theme: string) => {
    const host = new MemoryHost();
    host.brand = { project: "Talks", read: async () => (kept.text === null ? null : { text: kept.text, scope: kept.scope }), save: async (text, scope) => void Object.assign(kept, { text, scope }) };
    return new EditorSession(await newDeck(theme, theme), host, { saveDelay: 60_000 });
  };
  return { kept, open };
}

describe("a project's look", () => {
  it("is kept in the project's kit, whose own words an earlier editor still reads", async () => {
    const { kept, open } = project();
    const session = await open("Classic");
    await shareLook(session);
    const file = JSON.parse(kept.text!) as Record<string, unknown>;
    expect(kept.scope).toBe("project");
    expect(file).toMatchObject({ format: "kasten-brand", formatVersion: 1, theme: "Classic", colors: { accent1: session.deck.theme.colors.accent1.toLowerCase() } });
    const kit = parseKit(kept.text!)!;
    expect(kitText(kit)).toBe(kept.text);
    expect(kit.look?.theme).not.toHaveProperty("x-look");
    expect(followedMark(session.deck.theme)).toBe(markOf(kit));
  });

  it("is what a new deck starts with, which then follows it", async () => {
    const { kept, open } = project();
    await shareLook(await open("Dark"));
    const made = await newDeck("New", "Light");
    const kit = parseKit(kept.text!)!;
    expect(applyBrandToNewDeck(made, kit)).toBe(true);
    expect(made.deck.theme.name).toBe("Dark");
    expect(followedMark(made.deck.theme)).toBe(markOf(kit));
  });

  it("is offered when it changes, and changes the deck only when taken", async () => {
    const { open } = project();
    const [a, b] = [await open("Light"), await open("Dark")];
    await shareLook(a);
    render(<NewLookBar session={a} />);
    await act(async () => {});
    expect(screen.queryByRole("status")).toBeNull();
    await shareLook(b);
    act(() => void window.dispatchEvent(new Event("focus")));
    const take = await screen.findByRole("button", { name: "Use it here" });
    expect(a.deck.theme.name).toBe("Light");
    fireEvent.click(take);
    expect(a.deck.theme.name).toBe("Dark");
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    act(() => a.undo());
    expect(a.deck.theme.name).toBe("Light");
  });

  it("is not offered again once put off", async () => {
    const { open } = project();
    const [a, b] = [await open("Light"), await open("Dark")];
    await shareLook(a);
    await shareLook(b);
    const first = render(<NewLookBar session={a} />);
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    first.unmount();
    render(<NewLookBar session={a} />);
    await act(async () => {});
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("is none where the kit is the vault's", async () => {
    const { kept, open } = project();
    const session = await open("Light");
    await shareLook(session);
    kept.scope = "vault";
    expect(await projectKit(session)).toBeNull();
  });
});
