// The deck notes in the right dock are a page the person writes in: its keys are the page's, not the editor's.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { openDeck } from "../filmstrip/test-support.ts";
import { Workspace } from "../SlidesEditor.tsx";

afterEach(cleanup);

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

describe("keys typed in the deck notes", () => {
  it("do not start the slideshow with Ctrl+Enter, but still do from the slide", async () => {
    const made = await openDeck({ slides: 2 });
    Object.assign(made.host, { notesPanel: () => <div contentEditable suppressContentEditableWarning role="textbox" aria-label="Notes page" /> });
    const present = vi.fn();
    made.ui.actions.present = present;
    render(<Workspace session={made.session} ui={made.ui} />);
    act(() => made.ui.openDock("notes"));
    const page = screen.getByRole("textbox", { name: "Notes page" });
    fireEvent.keyDown(page, { key: "Enter", code: "Enter", ctrlKey: true });
    expect(present).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("application", { name: "Slide" }), { key: "Enter", code: "Enter", ctrlKey: true });
    expect(present).toHaveBeenCalledTimes(1);
  });
});
