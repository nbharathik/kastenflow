import { DeckEngine } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { runCommand } from "../commands/index.ts";
import type { AiStatus } from "../host.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { DesignReviewDialog } from "./DesignReviewDialog.tsx";
import { ReviewLine } from "./ReviewLine.tsx";
import { designWatch } from "./watch.ts";

afterEach(cleanup);

/** A deck of a title slide and three with a list, whose host has an assistant; the design of the deck was asked for. */
async function asked() {
  const host = new MemoryHost();
  let status: AiStatus = "idle";
  const listeners = new Set<() => void>();
  host.aiStatus = { current: () => status, subscribe: (listener) => (listeners.add(listener), () => void listeners.delete(listener)) };
  host.ai = { ask: async () => ({ status: "sent" }) };
  const session = new EditorSession(await newDeck("Review", "Light"), host, { saveDelay: 60_000, onError: (message) => expect.fail(message) });
  const ids = ["One", "Two", "Three"].map((title) => session.slides.add({ layout: "title-body", content: { title, body: "- first\n- second" } }) as string);
  const ui = new EditorUi();
  await runCommand("ai.design-deck", { session, ui });
  /** The assistant changes the deck's file, and the editor opens it again. */
  const assistant = (work: (engine: DeckEngine) => void) => {
    const engine = DeckEngine.open(session.core.save());
    work(engine);
    act(() => session.receive(engine.save()));
    engine.dispose();
  };
  const say = (next: AiStatus) => act(() => ((status = next), listeners.forEach((listener) => listener())));
  return { host, session, ui, ids, assistant, say, watch: designWatch(session), original: structuredClone(session.deck) };
}

/** Puts every one of the slides on another layout. */
const redesign = (ids: readonly string[]) => (engine: DeckEngine) => ids.forEach((slide) => engine.apply("set_layout", { slide, layout: "two-columns" }));
const slideOf = (session: EditorSession, id: string) => session.deck.slides.find((slide) => slide.id === id);

describe("a new design by the assistant", () => {
  it("is a row for each slide that changed, compared with the deck as it was when it was asked for", async () => {
    const { ids, assistant, watch } = await asked();
    expect(watch.waiting).toBe(false);
    assistant(redesign([ids[0]!, ids[2]!]));
    expect(watch.getSnapshot().rows.map((row) => [row.id, row.how])).toEqual([[ids[0], "changed"], [ids[2], "changed"]]);
  });

  it("undoes one slide of three, in its place and in one step, and keeps the others", async () => {
    const { session, ids, assistant, watch, original } = await asked();
    assistant(redesign(ids));
    const after = structuredClone(session.deck);
    const steps = session.stepLog.length;
    expect(watch.decide(ids[1]!, "undone")).toBe(true);
    expect(session.stepLog.length).toBe(steps + 1);
    expect(session.deck.slides.map((slide) => slide.id)).toEqual(original.slides.map((slide) => slide.id));
    expect(slideOf(session, ids[1]!)).toEqual(original.slides[2]);
    expect(slideOf(session, ids[0]!)).toEqual(after.slides[1]);
    expect(slideOf(session, ids[2]!)).toEqual(after.slides[3]);
    // Keep takes the undoing back.
    watch.decide(ids[1]!, "kept");
    expect(slideOf(session, ids[1]!)).toEqual(after.slides[2]);
    session.undo();
    session.undo();
    expect(session.deck.slides).toEqual(after.slides);
  });

  it("undoes everything in one step: slides changed, made, taken out and moved, and the theme", async () => {
    const { session, ids, assistant, watch, original } = await asked();
    assistant((engine) => {
      redesign([ids[0]!])(engine);
      engine.apply("add_slide", { layout: "section", content: { title: "New" } });
      engine.apply("delete_slides", { ids: [ids[1]!] });
      engine.apply("move_slides", { ids: [ids[2]!], to: 0 });
      engine.apply("apply_theme", { name: "Dark" });
    });
    const { rows, moved } = watch.getSnapshot();
    expect(rows.map((row) => row.how).sort()).toEqual(["added", "changed", "removed", "theme"]);
    expect(moved).toBe(true);
    const steps = session.stepLog.length;
    const after = structuredClone(session.deck);
    watch.undoAll();
    expect(session.stepLog.length).toBe(steps + 1);
    expect(session.deck).toEqual(original);
    expect(watch.waiting).toBe(false);
    session.undo();
    expect(session.deck).toEqual(after);
  });

  it("puts back a slide that was taken out, takes out one that was made, and puts back the theme, one by one", async () => {
    const { session, ids, assistant, watch, original } = await asked();
    assistant((engine) => {
      engine.apply("add_slide", { layout: "section", content: { title: "New" }, after: ids[2]! });
      engine.apply("delete_slides", { ids: [ids[1]!] });
      engine.apply("apply_theme", { name: "Dark" });
    });
    for (const row of watch.getSnapshot().rows) expect(watch.decide(row.id, "undone"), row.how).toBe(true);
    expect(session.deck.slides).toEqual(original.slides);
    expect(session.deck.theme).toEqual(original.theme);
  });

  it("never takes back what the person did meanwhile, nor a comment", async () => {
    const { session, ids, assistant, watch } = await asked();
    session.slides.setNotes("Mine", ids[2]!);
    const made = session.slides.add({ layout: "section", after: ids[2]! });
    await session.flush();
    assistant(redesign([ids[0]!]));
    session.slides.setNotes("Mine too", ids[1]!);
    session.review.add("Look here", {}, ids[0]!);
    expect(watch.getSnapshot().rows.map((row) => row.id)).toEqual([ids[0]]);
    watch.undoAll();
    expect(slideOf(session, ids[2]!)?.notes).toBe("Mine");
    expect(slideOf(session, ids[1]!)?.notes).toBe("Mine too");
    expect(session.deck.slides.some((slide) => slide.id === made)).toBe(true);
    expect(slideOf(session, ids[0]!)?.layout).toBe("title-body");
    expect(session.review.of(ids[0]!)).toHaveLength(1);
  });

  it("says when the person changed the same slide after it", async () => {
    const { session, ids, assistant, watch } = await asked();
    assistant(redesign([ids[0]!]));
    session.slides.setNotes("After", ids[0]!);
    expect(watch.getSnapshot().touched.has(ids[0]!)).toBe(true);
  });
});

describe("the line and the review", () => {
  it("waits for the assistant to be done, and says it elsewhere only when its tab is closed", async () => {
    const { session, ui, ids, host, assistant, say } = await asked();
    render(<ReviewLine session={session} ui={ui} />);
    say("working");
    assistant(redesign(ids));
    expect(screen.queryByRole("status")).toBeNull();
    ui.openDock(null);
    say("idle");
    expect(screen.getByRole("status").textContent).toContain("3 slides changed.");
    expect(host.notices).toEqual(["3 slides changed. Open the assistant to review."]);
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(ui.state.dialog).toBe("design-review");
  });

  it("goes by keys: arrows, K, U, and Escape keeps what was not undone", async () => {
    const { session, ui, ids, assistant, watch, original } = await asked();
    assistant(redesign(ids));
    let closed = 0;
    render(<DesignReviewDialog session={session} ui={ui} onClose={() => (closed += 1)} />);
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    expect(document.activeElement?.textContent).toBe("Keep");
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Slide 2: One");
    press("ArrowRight");
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Slide 3: Two");
    press("u");
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Slide 4: Three");
    press("k");
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Slide 2: One");
    press("Escape");
    expect(closed).toBe(1);
    expect(watch.waiting).toBe(false);
    expect(slideOf(session, ids[1]!)).toEqual(original.slides[2]);
    expect(slideOf(session, ids[0]!)?.layout).toBe("two-columns");
  });

  it("offers Undo first where a word changed, and names it", async () => {
    const { session, ui, ids, assistant } = await asked();
    assistant((engine) => engine.apply("set_notes", { slide: ids[0]!, notes: "Invented" }));
    render(<DesignReviewDialog session={session} ui={ui} onClose={() => {}} />);
    expect(screen.getByText("Words changed: “Invented” is new.")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("Undo");
  });
});
