// What is pasted from another deck takes this deck's look, and a small bar offers the look it had: the same paste made otherwise, and
// still one step of undo.

import { DeckEngine } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { loadEngine } from "../../test/engine.ts";
import { shape } from "../factory.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { EMPTY, type Clip, decode, encode } from "./format.ts";
import { LookHost } from "./LookHost.tsx";
import { lookOffer } from "./look-offer.ts";
import { pasteContents } from "./paste.ts";
import { forget } from "./store.ts";

beforeEach(forget);
afterEach(cleanup);

let made = 1;
/** A deck of its own: the seed is what tells one deck's ids from another's. */
async function deck(theme: string) {
  await loadEngine();
  const session = new EditorSession(DeckEngine.create(theme, theme, ++made), new MemoryHost(), { saveDelay: 60_000 });
  session.slides.add({ layout: "title-only" });
  return session;
}

/** The bar beside the part of an editor the slide is in. */
const renderEditor = (session: EditorSession) =>
  render(
    <div className="ks-editor">
      <div className="ks-center" />
      <LookHost session={session} />
    </div>,
  );

/** Pastes as a key does, from what the clipboard carried between two windows. */
const paste = (session: EditorSession, clip: Clip | null) => act(() => pasteContents({ session, ui: new EditorUi() }, { ...EMPTY, clip: decode(encode(clip!)) }));

describe("a paste from another deck", () => {
  it("gives slides this deck's look, and their own when asked, in one step of undo", async () => {
    const [from, into] = [await deck("Dark"), await deck("Light")];
    const before = into.core.save();
    renderEditor(into);
    await paste(into, from.slideClipboard.copy());
    expect(into.slide.layout).toBe("title-only");
    const button = await screen.findByRole("button", { name: "Keep its own look" });
    const place = into.deck.slides.findIndex((slide) => slide.id === into.state.slideId);

    fireEvent.click(button);
    const layout = into.deck.theme.layouts.find((one) => one.name === into.slide.layout);
    expect(layout?.background?.color).toBe(from.deck.theme.colors.bg1);
    expect(into.deck.slides.findIndex((slide) => slide.id === into.state.slideId)).toBe(place);
    // And back, as often as one likes.
    fireEvent.click(await screen.findByRole("button", { name: "Use this deck's look" }));
    expect(into.slide.layout).toBe("title-only");
    fireEvent.click(await screen.findByRole("button", { name: "Keep its own look" }));
    act(() => into.undo());
    expect(into.core.save()).toBe(before);
    expect(screen.queryByRole("group", { name: "How the paste looks" })).toBeNull();
  });

  it("gives elements their own colours in the place they were pasted", async () => {
    const [from, into] = [await deck("Dark"), await deck("Light")];
    from.elements.insert([{ ...shape("rect", { x: 40, y: 60, w: 100, h: 50 }), style: { fill: { color: "accent2" } } }]);
    renderEditor(into);
    await paste(into, from.clipboard.copy());
    const last = () => into.slide.elements.at(-1)!;
    expect(last().style?.fill?.color).toBe("accent2");
    fireEvent.click(await screen.findByRole("button", { name: "Keep its own look" }));
    expect(last().style?.fill?.color).toBe(from.deck.theme.colors.accent2);
    expect(last()).toMatchObject({ x: 40, y: 60 });
    expect(into.state.selection).toEqual([last().id]);
  });

  it("goes with the next change, and never asks where nothing would differ", async () => {
    const [from, into, alike] = [await deck("Dark"), await deck("Light"), await deck("Light")];
    renderEditor(into);
    await paste(into, from.slideClipboard.copy());
    await screen.findByRole("button", { name: "Keep its own look" });
    act(() => into.slides.add({ layout: "blank" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Keep its own look" })).toBeNull());
    await paste(into, alike.slideClipboard.copy());
    expect(lookOffer(into)).toBeNull();
    await paste(into, into.slideClipboard.copy());
    expect(lookOffer(into)).toBeNull();
  });
});
