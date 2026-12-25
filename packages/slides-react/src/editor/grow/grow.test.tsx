// The plus at the end of a part: where it stands, what it opens, and what one undo takes back.

import type { Element } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { SlideCanvas } from "../canvas/SlideCanvas.tsx";
import { commandOf, isEnabled, runCommand } from "../commands/index.ts";
import type { BlockKind } from "../ideas/blocks.ts";
import { insertBlock } from "../ideas/apply.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";

afterEach(cleanup);

async function open(kind: BlockKind) {
  const session = new EditorSession(await newDeck("Talk"), new MemoryHost(), { saveDelay: 60_000 });
  const ui = new EditorUi();
  ui.setZoom(1);
  session.slides.add({ layout: "title-only" });
  const id = insertBlock(session, kind)!;
  render(<SlideCanvas session={session} ui={ui} />);
  const items = () => session.core.partItems(session.slide.id, session.slide.elements.find((e) => e.id === id)!)!.items;
  const words = () => JSON.stringify(session.slide.elements);
  return { session, ui, id, items, words };
}

const plus = () => screen.queryByRole("button", { name: "Add an item" });
const wordsOf = (element: Element | undefined) => (element?.type === "text" ? element.text.paragraphs.flatMap((p) => p.runs.map((r) => r.t)).join("") : undefined);

describe("the plus at the end of a part", () => {
  it("adds an item, opens its name with the words selected, and one undo takes it back", async () => {
    const { session, ui, id, items, words } = await open("steps");
    const before = words();
    fireEvent.click(plus()!);
    expect(items()).toHaveLength(4);
    expect(session.state.inside).toEqual([id]);
    expect(session.state.editing).toBe(items()[3]!.title);
    expect(ui.state.text?.selectedText()).toBe("Next");
    act(() => session.stopEditing());
    act(() => session.undo());
    expect(words()).toBe(before);
  });

  it("is not there for a part that is full, uneven or none", async () => {
    const { session, id, items } = await open("steps");
    act(() => void session.core.applyBatch([["grow_part", { slide: session.slide.id, id, change: "add" }], ["grow_part", { slide: session.slide.id, id, change: "add" }]]));
    expect(items()).toHaveLength(5);
    expect(plus()).toBeNull();
    act(() => void insertBlock(session, "quote"));
    expect(plus()).toBeNull();
  });

  it("adds after the item picked, and the minus takes that one away", async () => {
    const { session, ui, id, items } = await open("team");
    const [first, second] = items();
    act(() => session.enterGroup(id, first!.title));
    act(() => void runCommand("part.add-item", { session, ui }));
    expect(items().map((item) => item.title)[2]).toBe(second!.title);
    act(() => session.stopEditing());
    fireEvent.click(screen.getByRole("button", { name: "Remove this item" }));
    expect(items().map((item) => item.title).slice(0, 2)).toEqual([first!.title, second!.title]);
    expect(session.state.selection).toEqual([id]);
  });

  it("keeps what was being typed when the next line of an agenda is asked for", async () => {
    const { session, ui, id, items } = await open("agenda");
    const list = items()[0]!.title;
    act(() => session.enterGroup(id, list));
    act(() => session.startEditing(list));
    act(() => ui.state.text!.selectAll());
    act(() => ui.state.text!.insertText("Only this"));
    act(() => void runCommand("part.add-item", { session, ui }));
    const element = session.scope.find((e) => e.id === list);
    expect(wordsOf(element)).toContain("Only this");
  });

  it("is offered by the command only where a part is picked", async () => {
    const { session, ui } = await open("comparison");
    const add = commandOf("part.add-item");
    expect(isEnabled(add, { session, ui })).toBe(true);
    act(() => session.select([]));
    expect(isEnabled(add, { session, ui })).toBe(false);
  });
});
