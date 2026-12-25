// Words typed in the notes are never lost, whatever makes the box go away before they were written to the slide.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { idsOf, openDeck } from "../filmstrip/test-support.ts";
import { NotesPane } from "./NotesPane.tsx";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("ks-notes-open", "1");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const field = () => screen.getByRole("textbox", { name: "Speaker notes for this slide" });
const type = (text: string) => {
  field().textContent = text;
  fireEvent.input(field());
};

async function setup() {
  const made = await openDeck({ slides: 2 });
  const pane = (mode: "visible" | "hidden") => (
    <Activity mode={mode}>
      <div className="ks-editor">
        <div className="ks-stage" tabIndex={0} />
        <NotesPane session={made.session} ui={made.ui} />
      </div>
    </Activity>
  );
  const view = render(pane("visible"));
  return { ...made, ids: idsOf(made.session), go: (mode: "visible" | "hidden") => view.rerender(pane(mode)) };
}

describe("words typed a moment ago", () => {
  it("are written when the notes are folded, by Escape and by the command", async () => {
    const { session, ui } = await setup();
    field().focus();
    type("By Escape");
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(session.slide.notes).toBe("By Escape");
    act(() => ui.toggleNotes());
    type("By the command");
    act(() => ui.toggleNotes());
    expect(session.slide.notes).toBe("By the command");
  });

  it("are written when the tab is hidden, and still there when it is shown again", async () => {
    const { session, go } = await setup();
    type("Before hiding");
    go("hidden");
    expect(session.slide.notes).toBe("Before hiding");
    go("visible");
    expect(field().textContent).toBe("Before hiding");
  });

  it("wait for their slide when it would not take them, through folding and changing slides, and are written when it will", async () => {
    const { session, ui, ids } = await setup();
    const refused = vi.spyOn(session.slides, "setNotes").mockImplementation(() => {});
    type("Not taken yet");
    act(() => ui.toggleNotes());
    act(() => session.goTo(ids[1]!));
    act(() => ui.toggleNotes());
    expect(field().textContent).toBe("");
    act(() => session.goTo(ids[0]!));
    expect(field().textContent).toBe("Not taken yet");
    refused.mockRestore();
    fireEvent.blur(field());
    expect(session.slide.notes).toBe("Not taken yet");
  });
});
