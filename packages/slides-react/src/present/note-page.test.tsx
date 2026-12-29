import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { readNotePage } from "./note-page.ts";
import { NotePage } from "./NotePage.tsx";
import { NotePages, Notes } from "./notes.tsx";
import { readMessage } from "./sync.ts";

afterEach(cleanup);

describe("a link to a page in the notes", () => {
  const notes = "Say what [the plan](page:projects/My%20plan.md#Costs) comes to, and [the site](https://example.org).";

  it("opens the page where the window can open one", () => {
    const open = vi.fn();
    render(
      <NotePages.Provider value={open}>
        <Notes markdown={notes} />
      </NotePages.Provider>,
    );
    fireEvent.click(screen.getByRole("link", { name: "the plan" }));
    expect(open).toHaveBeenCalledWith("projects/My plan.md", "Costs");
  });

  it("is its words where it cannot, a file for someone else among them", () => {
    render(<Notes markdown={notes} />);
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["the site"]);
    expect(document.body.textContent).toContain("Say what the plan comes to");
    expect(document.body.innerHTML).not.toContain("page:");
  });
});

describe("the page beside the slide", () => {
  it("shows its words, and Esc puts it away and does nothing else", () => {
    const close = vi.fn();
    const under = vi.fn();
    window.addEventListener("keydown", under);
    render(<NotePage page={{ path: "a.md", section: "Costs", title: "Plan", markdown: "- Two **trains**" }} onClose={close} />);
    expect(screen.getByRole("dialog", { name: "Plan" }).textContent).toContain("Plan › Costs");
    expect(screen.getByRole("listitem").textContent).toBe("Two trains");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(under).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.body, { key: "Escape" });
    window.removeEventListener("keydown", under);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe("the word for a page between the two windows", () => {
  it("is read as a question or an answer, and nothing else is", () => {
    expect(readMessage({ type: "page", page: { path: "a.md", section: "" } })).toEqual({ type: "page", page: { path: "a.md", section: null } });
    expect(readNotePage({ path: "a.md", title: "A", markdown: "words" })).toEqual({ path: "a.md", section: null, title: "A", markdown: "words" });
    expect(readNotePage({ path: 3 })).toBeNull();
    expect(readMessage({ type: "page" })).toBeNull();
  });
});
