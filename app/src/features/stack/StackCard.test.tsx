import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { loadNotePage } from "../workspace/page/LazyNotePage";

import { usePeek } from "../peek/store";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { derive } from "../workspace/store-layout";
import { useWorkspace } from "../workspace/store";
import { focusedPane, initialLayout } from "../workspace/tabs";
import { AppShell } from "../../shell/AppShell";

beforeAll(async () => { await loadNotePage(); }, 60_000);

const SEED = {
  "library/plan.md": "---\ntitle: Plan\n---\nThe plan, with [[Other]] in it.\n",
  "library/notes.md": "---\ntitle: Notes\n---\nSome notes.\n",
  "library/other.md": "---\ntitle: Other\n---\nAnother page.\n",
};

beforeEach(() => {
  localStorage.clear();
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], stack: [], stackOpen: false });
  usePeek.setState({ peek: null });
});
afterEach(cleanup);

describe("a quick-glance card", () => {
  it("opens a link followed inside it in a new tab, keeping the page that was open", async () => {
    render(<AppShell connect={async () => ({ client: new MemoryVault(SEED) })} />);
    await screen.findByRole("navigation", { name: "Sidebar" });
    await act(async () => useWorkspace.getState().openPath("library/notes.md"));
    await act(async () => useWorkspace.getState().openInStack("library/plan.md"));
    const card = await screen.findByRole("article", { name: "Plan" });
    const link = await vi.waitFor(() => card.querySelector<HTMLElement>(".kasten-mention") ?? Promise.reject(new Error("no link yet")), { timeout: 10_000 });
    await act(async () => link.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })));
    const { layout, place } = useWorkspace.getState();
    expect(place.path).toBe("library/other.md");
    expect(focusedPane(layout).tabs.map((tab) => tab.place.path)).toEqual(["library/notes.md", "library/other.md"]);
  });

  it("keeps the keyboard: on the next card as one is closed, and back where it was when the stack closes", async () => {
    render(<AppShell connect={async () => ({ client: new MemoryVault(SEED) })} />);
    const search = await screen.findByRole("button", { name: /^Search/ });
    search.focus();
    await act(async () => useWorkspace.getState().openInStack("library/plan.md"));
    await act(async () => useWorkspace.getState().openInStack("library/notes.md"));
    const close = async (name: string) => (await screen.findByRole("article", { name })).querySelector<HTMLElement>('[aria-label="Close card"]')!;
    const first = await close("Notes");
    first.focus();
    await act(async () => first.click());
    const last = await close("Plan");
    expect(document.activeElement).toBe(last);
    await act(async () => last.click());
    expect(document.activeElement).toBe(search);
  });

  it("keeps the keyboard on a card as it is moved, also at an end of the stack", async () => {
    render(<AppShell connect={async () => ({ client: new MemoryVault(SEED) })} />);
    await screen.findByRole("navigation", { name: "Sidebar" });
    for (const name of ["plan", "notes", "other"]) await act(async () => useWorkspace.getState().openInStack(`library/${name}.md`));
    const card = await screen.findByRole("article", { name: "Other" });
    const button = (label: string) => card.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
    button("Move down").focus();
    await act(async () => button("Move down").click());
    expect(document.activeElement).toBe(button("Move down"));
    await act(async () => button("Move down").click());
    expect(useWorkspace.getState().stack.at(-1)).toBe("library/other.md");
    expect(document.activeElement).toBe(button("Move up"));
  });
});
