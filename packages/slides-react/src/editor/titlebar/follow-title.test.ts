import { DeckEngine } from "@kasten-slides/wasm";
import { describe, expect, it, vi } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { plainText } from "../factory.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { followTitle } from "./follow-title.ts";

async function open(name = "Untitled presentation", text?: string) {
  const session = new EditorSession(text ? DeckEngine.open(text) : await newDeck(name), new MemoryHost(), { saveDelay: 60_000 });
  followTitle(session);
  const write = (words: string, slide = 0) => {
    session.goTo(session.deck.slides[slide]!.id);
    session.elements.setText(session.slide.elements.find((e) => e.placeholder === "title")!.id, plainText(words));
  };
  return { session, write, name: () => session.deck.title };
}

describe("the name of a deck", () => {
  it("is the title of its first slide while nobody has named it, in one step of undo with the words", async () => {
    const { session, write, name } = await open();
    write("Why search fails");
    expect(name()).toBe("Why search fails");
    write("Why search often fails");
    expect(name()).toBe("Why search often fails");
    session.undo();
    expect(name()).toBe("Why search fails");
    session.undo();
    expect(name()).toBe("Untitled presentation");
    expect(session.state.undoLabel).toBeUndefined();
    session.redo();
    expect(name()).toBe("Why search fails");
  });

  it("goes on following after the deck was closed", async () => {
    const first = await open();
    first.write("Draft");
    const again = await open("", first.session.core.save());
    again.write("Final");
    expect(again.name()).toBe("Final");
  });

  it("stays when it was given by hand, before or after", async () => {
    const mine = await open("My talk");
    mine.write("Welcome");
    expect(mine.name()).toBe("My talk");
    // The name typed when the deck was made is also its first title: it is still a name somebody typed.
    const same = await open("My talk");
    same.write("My talk");
    same.write("Another title");
    expect(same.name()).toBe("My talk");
    const later = await open();
    later.write("Draft");
    later.session.slides.setTitle("Lecture 4");
    later.write("Search");
    expect(later.name()).toBe("Lecture 4");
    // Nor when the title says the same for a while.
    later.write("Lecture 4");
    later.write("Lecture 4, trees");
    expect(later.name()).toBe("Lecture 4");
  });

  it("is given by hand in one step of undo, after which it follows again", async () => {
    const { session, write, name } = await open();
    write("Draft");
    session.slides.setTitle("Lecture 4");
    session.undo();
    expect(name()).toBe("Draft");
    write("Search");
    expect(name()).toBe("Search");
  });

  it("follows words that came another way, and leaves a move of the title a step as small as any", async () => {
    const { session, write, name } = await open();
    write("Search");
    const slide = session.slide;
    const title = slide.elements.find((e) => e.placeholder === "title")!;
    const batch = vi.spyOn(session.core, "applyBatch");
    session.run(() => session.core.apply("transform_elements", { slide: slide.id, items: [{ id: title.id, x: 80, y: 80 }] }));
    expect(batch).not.toHaveBeenCalled();
    session.run(() => session.core.apply("patch_elements", { slide: slide.id, patches: [{ id: title.id, patch: { text: plainText("Finding") as never } }] }));
    expect(name()).toBe("Finding");
  });

  it("goes back in one step when words are replaced in the whole deck", async () => {
    const { session, write, name } = await open();
    write("The cat");
    expect(session.elements.replaceAll("cat", "lion")).toBe(1);
    expect(name()).toBe("The lion");
    session.undo();
    expect(name()).toBe("The cat");
    expect(JSON.stringify(session.slide.elements)).toContain("The cat");
  });

  it("does not follow another slide, or a title that is emptied", async () => {
    const { session, write, name } = await open();
    write("Search");
    session.slides.add({ layout: "title-body" });
    write("Method", 1);
    expect(name()).toBe("Search");
    write("");
    expect(name()).toBe("Search");
  });
});
