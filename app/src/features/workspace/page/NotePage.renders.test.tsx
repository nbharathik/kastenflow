// Typing in a page draws only what reads the text, and a save's counts
// do not make the open pages look their mentions up again.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../../lib/store";
import type { PageEditorProps } from "../../pages/editor/PageEditor";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { noteAt } from "../tree";
import { NotePage } from "./NotePage";
import { pageParts } from "./page-parts";

const PATH = "library/plan.md";
const TEXT = "---\ntitle: Plan\n---\nMine.\n";
const OTHER = "library/other.md";

const seen = vi.hoisted(() => ({ editor: undefined as undefined | ((body: string) => void), subPages: 0, mentions: 0, header: 0 }));

vi.mock("../../pages/editor/PageEditor", () => ({
  PageEditor: (props: PageEditorProps) => {
    seen.editor = props.onChange;
    return <div data-testid="page-editor" />;
  },
}));
vi.mock("../../pages/editor/blocks/wikilink-view", async (orig) => ({ ...(await orig<object>()), refreshMentions: () => void seen.mentions++ }));
vi.mock("./SubPages", () => ({
  SubPages: () => {
    seen.subPages++;
    return null;
  },
}));
vi.mock("../../pages/page/PageHeader", () => ({
  PageHeader: () => {
    seen.header++;
    return null;
  },
}));

async function open() {
  const vault = new MemoryVault({ [PATH]: TEXT, [OTHER]: "---\ntitle: Other\n---\nElsewhere.\n" });
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.getState().openPath(PATH);
  render(<NotePage client={vault} path={PATH} />);
  await screen.findByTestId("page-editor", {}, { timeout: 20_000 });
}

// The panel, the find bar and their like are at hand, as in a window that has been at rest.
beforeAll(pageParts);
beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("a page's drawing while typing", () => {
  it("draws the header and the sub-pages again only when something they show changes", async () => {
    await open();
    const subPages = seen.subPages;
    const header = seen.header;
    for (let i = 1; i <= 5; i++) act(() => seen.editor!(`Mine, and ${"more ".repeat(i)}`));
    expect(seen.subPages - subPages).toBe(0);
    expect(seen.header - header).toBe(0);
  });

  it("draws the header and the sub-pages again only when something they show changes, with the right panel open", async () => {
    useShell.setState({ panels: [useWorkspace.getState().layout.focus] });
    await open();
    expect(screen.getByRole("complementary", { name: "Page details" })).toBeTruthy();
    const subPages = seen.subPages;
    const header = seen.header;
    for (let i = 1; i <= 5; i++) act(() => seen.editor!(`Mine, and ${"more ".repeat(i)}`));
    expect(seen.subPages - subPages).toBe(0);
    expect(seen.header - header).toBe(0);
    useShell.setState({ panels: [] });
  });

  it("does not draw the page again when another note's metadata changes", async () => {
    await open();
    const other = noteAt(useWorkspace.getState().notes, OTHER)!;
    const header = seen.header;
    const subPages = seen.subPages;
    // A new title goes into the list (a save's counts are held apart from it), so this changes `notes`.
    for (let i = 1; i <= 3; i++) act(() => useWorkspace.getState().noteChanged({ ...other, title: `Other ${i}` }));
    expect(noteAt(useWorkspace.getState().notes, OTHER)!.title).toBe("Other 3");
    // The sub-pages are not given the whole list: they read what they need themselves, so a save elsewhere does not draw the page.
    expect(seen.subPages - subPages).toBe(0);
    expect(seen.header - header).toBe(0);
    // Its own note changing still draws it.
    const own = noteAt(useWorkspace.getState().notes, PATH)!;
    act(() => useWorkspace.getState().noteChanged({ ...own, title: "Plan B" }));
    expect(seen.header - header).toBeGreaterThan(0);
  });

  it("does not look mentions up again for a save's counts, but does for a new title", async () => {
    await open();
    const meta = noteAt(useWorkspace.getState().notes, PATH)!;
    const before = seen.mentions;
    for (let i = 1; i <= 5; i++) act(() => useWorkspace.getState().noteChanged({ ...meta, words: i, excerpt: `typed ${i}`, modified: meta.modified + i }));
    expect(seen.mentions - before).toBe(0);
    act(() => useWorkspace.getState().noteChanged({ ...meta, title: "Plan B" }));
    expect(seen.mentions - before).toBeGreaterThan(0);
  });
});
