import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { idsOf, openDeck } from "../filmstrip/test-support.ts";
import { NotesPane } from "./NotesPane.tsx";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

async function setup() {
  const made = await openDeck({ slides: 2 });
  render(
    <div className="ks-editor">
      <div className="ks-stage" tabIndex={0} data-testid="stage" />
      <button type="button">Elsewhere</button>
      <NotesPane session={made.session} ui={made.ui} />
    </div>,
  );
  return { ...made, ids: idsOf(made.session) };
}

const box = () => screen.queryByRole("textbox", { name: "Speaker notes for this slide" });
const line = () => screen.getByRole("button", { name: /notes/i });
const type = (text: string) => {
  box()!.textContent = text;
  fireEvent.input(box()!);
};

describe("the line the notes fold to", () => {
  it("asks for notes, or has the first words of the slide shown, and follows both", async () => {
    const { session, ids } = await setup();
    expect(line().textContent).toBe("Add notes");
    expect(line().getAttribute("aria-expanded")).toBe("false");
    act(() => session.slides.setNotes("Start with **the question**\n\n- then wait", ids[0]));
    expect(line().textContent).toBe("Notes:“Start with the question then wait”");
    act(() => session.goTo(ids[1]!));
    expect(line().textContent).toBe("Add notes");
  });

  it("opens into the box with the caret after the words, and Escape folds it and gives the keys to the slide", async () => {
    const { session, ids } = await setup();
    act(() => session.slides.setNotes("One\n\nTwo", ids[0]));
    fireEvent.click(line());
    expect(document.activeElement).toBe(box());
    const { anchorNode, isCollapsed } = document.getSelection()!;
    expect([anchorNode?.textContent, isCollapsed]).toEqual(["Two", true]);
    fireEvent.keyDown(box()!, { key: "Escape" });
    expect(box()).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId("stage"));
  });

  it("folds with its own line, and by the command, and the keys go to the slide", async () => {
    const { ui } = await setup();
    fireEvent.click(line());
    fireEvent.click(line());
    expect(box()).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId("stage"));
    act(() => ui.toggleNotes());
    expect(document.activeElement).toBe(box());
    act(() => ui.toggleNotes());
    expect(document.activeElement).toBe(screen.getByTestId("stage"));
  });

  it("leaves the keys where they are when it is opened to show something, or folded from elsewhere", async () => {
    const { ui } = await setup();
    const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
    elsewhere.focus();
    act(() => ui.showNotes());
    expect(box()).not.toBeNull();
    expect(document.activeElement).toBe(elsewhere);
    act(() => ui.toggleNotes());
    expect(document.activeElement).toBe(elsewhere);
  });

  it("says about how long the words take to say, as they are typed", async () => {
    await setup();
    fireEvent.click(line());
    expect(line().textContent).toBe("Notes");
    type("Open with a question");
    expect(line().textContent).toBe("NotesAbout 10 sec to say");
  });

  it("keeps what was typed when the notes are folded and opened again", async () => {
    const { session } = await setup();
    fireEvent.click(line());
    type("Open with a question");
    fireEvent.click(line());
    // The words are written to the slide as the notes leave.
    expect(session.slide.notes).toBe("Open with a question");
    expect(line().textContent).toBe("Notes:“Open with a question”");
    fireEvent.click(line());
    expect(box()!.textContent).toBe("Open with a question");
  });
});
