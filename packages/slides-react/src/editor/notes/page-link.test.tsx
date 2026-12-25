import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { openDeck } from "../filmstrip/test-support.ts";
import { NotesPane } from "./NotesPane.tsx";
import { toMarkdown } from "./to-markdown.ts";

afterEach(cleanup);

async function setup() {
  const made = await openDeck({ slides: 2 });
  const { host } = made.session;
  host.pickPage = vi.fn(async () => ({ path: "projects/My plan.md", title: "My plan" }));
  host.openPage = vi.fn();
  act(() => made.session.slides.setNotes("Say **hello** to all.", made.session.state.slideId));
  render(<NotesPane session={made.session} ui={made.ui} />);
  // The notes are one line until they are opened.
  if (!screen.queryByRole("textbox")) act(() => made.ui.toggleNotes());
  return { ...made, host, field: screen.getByRole("textbox") };
}

const flush = () => act(async () => void (await new Promise((done) => setTimeout(done, 0))));

describe("links to pages in the notes", () => {
  it("make the words picked a link, kept as Markdown on the slide", async () => {
    const { session, field } = await setup();
    const range = document.createRange();
    range.selectNodeContents(field.querySelector("strong")!);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    fireEvent.click(screen.getByRole("button", { name: "Link a page in the notes" }));
    await flush();
    expect(field.querySelector("a")?.getAttribute("href")).toBe("page:projects/My%20plan.md");
    fireEvent.blur(field);
    expect(session.slide.notes).toContain("[hello](page:projects/My%20plan.md)");
  });

  it("write the page's name at the end when nothing is picked, from Ctrl+K too, and open with Ctrl", async () => {
    const { host, field } = await setup();
    getSelection()!.removeAllRanges();
    fireEvent.keyDown(field, { key: "k", ctrlKey: true });
    await flush();
    expect(toMarkdown(field)).toBe("Say **hello** to all. [My plan](page:projects/My%20plan.md)");
    const link = field.querySelector("a")!;
    fireEvent.click(link);
    expect(host.openPage).not.toHaveBeenCalled();
    fireEvent.click(link, { ctrlKey: true });
    expect(host.openPage).toHaveBeenCalledWith("projects/My plan.md", "peek", null);
  });

  it("come back as links when the notes are shown again", async () => {
    const { session, field } = await setup();
    act(() => session.slides.setNotes("See [the plan](page:a.md#Costs).", session.state.slideId));
    expect(field.querySelector("a")?.getAttribute("href")).toBe("page:a.md#Costs");
    expect(toMarkdown(field)).toBe("See [the plan](page:a.md#Costs).");
  });
});

describe("the page a slide came from", () => {
  it("is one press away on the strip over the notes, and is not there for a slide that came from none", async () => {
    const { session, host } = await setup();
    expect(screen.queryByRole("button", { name: /came from/ })).toBeNull();
    act(() => void session.run(() => session.core.apply("add_page_contents", { slide: session.state.slideId, markdown: "Two trains.", source: { page: "projects/plan.md", title: "Plan", section: "Costs", kind: "section" }, sizes: {} })));
    fireEvent.click(screen.getByRole("button", { name: "Open the page this slide came from: Plan" }));
    expect(host.openPage).toHaveBeenCalledWith("projects/plan.md", "peek", "Costs");
  });
});
