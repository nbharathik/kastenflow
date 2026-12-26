import type { Element } from "@kasten-slides/wasm";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { withPages } from "../../pages/fake-pages.ts";
import { newDeck } from "../../test/engine.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { PageChangesDialog } from "./PageChangesDialog.tsx";
import { RestOffer } from "./RestOffer.tsx";
import { putBlocks } from "./put.ts";

afterEach(cleanup);

async function start(markdown: string) {
  const host = new MemoryHost();
  const pages = withPages(host, [{ path: "plan.md", title: "Plan", markdown }]);
  const session = new EditorSession(await newDeck(), host, { saveDelay: 60_000, onError: (message) => expect.fail(message) });
  session.slides.add({ layout: "title-body" });
  return { session, pages };
}

describe("comparing with the page", () => {
  it("shows old and new, and Update is where Enter is", async () => {
    const { session, pages } = await start("The cost is ten.");
    const [id] = await putBlocks(session, { page: "plan.md", markdown: "The cost is ten." });
    pages.edit("plan.md", "The cost is twelve.");
    const onClose = vi.fn();
    render(<PageChangesDialog session={session} ui={new EditorUi()} onClose={onClose} />);
    const update = await screen.findByRole("button", { name: "Update" });
    await waitFor(() => expect(document.activeElement).toBe(update));
    expect(document.querySelector("del")?.textContent).toBe("ten");
    expect(document.querySelector("ins")?.textContent).toBe("twelve");
    fireEvent.click(update);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(session.slide.elements.find((element) => element.id === id) as Element).toMatchObject({ text: { paragraphs: [{ runs: [{ t: "The cost is twelve." }] }] } });
  });

  it("says plainly that nothing on the page is like it", async () => {
    const { session, pages } = await start("The cost is ten.");
    await putBlocks(session, { page: "plan.md", markdown: "The cost is ten." });
    pages.edit("plan.md", "Else.");
    render(<PageChangesDialog session={session} ui={new EditorUi()} onClose={() => undefined} />);
    expect(await screen.findByText(/Nothing on the page is like it now/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Update" })).toBeNull();
  });
});

describe("the offer of a next slide", () => {
  it("stands while something is left, and its button adds the slide", async () => {
    const markdown = Array.from({ length: 60 }, (_, i) => `- point ${i + 1}`).join("\n");
    const { session } = await start(markdown);
    render(<RestOffer session={session} />);
    const count = session.deck.slides.length;
    await putBlocks(session, { page: "plan.md", markdown });
    fireEvent.click(await screen.findByRole("button", { name: "Add next slide" }));
    expect(session.deck.slides.length).toBeGreaterThan(count);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
