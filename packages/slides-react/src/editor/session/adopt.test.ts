// A change the host made to the deck's file for the editor (a script run) is taken in as one step of undo, not as a file that
// changed under it: the history stays, and the echo of the file does not become a conflict.

import { DeckEngine } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "./session.ts";

/** The deck of `engine` with one slide more, as the text a host would have written. */
function withSlide(engine: DeckEngine): string {
  const copy = DeckEngine.open(engine.save());
  copy.apply("add_slide", { layout: "blank" });
  const text = copy.save();
  copy.dispose();
  return text;
}

describe("adopting what the host wrote to the deck's file", () => {
  it("keeps the undo steps, and one undo takes the change back", async () => {
    const host = new MemoryHost();
    const session = new EditorSession(await newDeck("Talk"), host, { saveDelay: 60_000 });
    session.slides.add({ layout: "blank" });
    await session.flush();
    const before = session.deck.slides.length;
    const undoable = session.state.canUndo;
    expect(undoable).toBe(true);

    expect(session.adopt(withSlide(session.core))).toBe(true);
    expect(session.deck.slides.length).toBe(before + 1);
    expect(session.state.canUndo).toBe(true);
    session.undo();
    expect(session.deck.slides.length).toBe(before);
    // Undo again reaches the step made before the run: the history was not wiped.
    expect(session.state.canUndo).toBe(true);
  });

  it("does not make the file's own echo a conflict, even after the person has typed again", async () => {
    const host = new MemoryHost();
    const session = new EditorSession(await newDeck("Talk"), host, { saveDelay: 60_000 });
    const text = withSlide(session.core);
    expect(session.adopt(text)).toBe(true);
    await session.flush();
    // What the watcher reports a moment later is the text that was adopted.
    session.slides.add({ layout: "blank" });
    session.receive(text);
    expect(session.state.saving.status).not.toBe("conflict");
    expect(session.deck.slides.length).toBe(3);
  });

  it("does nothing and says so when there are unsaved changes, so the caller leaves it to the file watcher", async () => {
    const session = new EditorSession(await newDeck("Talk"), new MemoryHost(), { saveDelay: 60_000 });
    const text = withSlide(session.core);
    session.slides.add({ layout: "blank" });
    expect(session.state.saving.status).toBe("unsaved");
    expect(session.adopt(text)).toBe(false);
    expect(session.deck.slides.length).toBe(2);
  });
});
