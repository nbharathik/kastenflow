import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../workspace/preview/memory-vault";
import { derive } from "../workspace/store-layout";
import { useWorkspace } from "../workspace/store";
import { initialLayout } from "../workspace/tabs";
import { Inbox } from "./Inbox";
import { Triage } from "./Triage";
import { TriageCard } from "./TriageCard";

let vault: MemoryVault;

const SEED = {
  "projects/pottery/_project.md": "---\ntitle: Pottery\ntype: project\n---\nThe studio.\n",
  "projects/pottery/cards/kiln.md": "---\ntitle: Kiln firing\ntype: card\ntags: [studio]\n---\nStoneware glaze needs a slow kiln firing to cone six.\n",
  "projects/pottery/cards/glaze.md": "---\ntitle: Glaze recipes\ntype: card\ntags: [studio]\n---\nA stoneware glaze for the kiln, cone six.\n",
  "library/music.md": "---\ntitle: Music\n---\nScales and chords.\n",
  "library/books.md": "---\ntitle: Books\n---\nNovels to read.\n",
  "inbox/test-kiln.md": "---\ntitle: Test the new kiln\ntype: card\n---\nFire a stoneware glaze test at cone six.\n",
};

async function start() {
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
  const cards = (await vault.list()).filter((n) => n.path.startsWith("inbox/"));
  return render(<Triage cards={cards} onExit={() => {}} />);
}

const realTrash = useWorkspace.getState().trash;

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  useWorkspace.setState({ trash: realTrash });
});

describe("the card in triage", () => {
  it("stays drawn when its tab is shown again", async () => {
    vault = new MemoryVault({ "inbox/test-kiln.md": "---\ntitle: Test the new kiln\ntype: card\n---\nFire a **stoneware** glaze test.\n" });
    useWorkspace.setState({ client: vault, ready: true, notes: await vault.list() });
    const [card] = await vault.list();
    const tab = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <TriageCard card={card!} />
      </Activity>
    );
    const view = render(tab("visible"));
    const drawn = await screen.findByText("stoneware", { selector: "strong" });
    view.rerender(tab("hidden"));
    view.rerender(tab("visible"));
    expect(screen.getByText("stoneware", { selector: "strong" })).toBe(drawn);
    await act(async () => {});
    expect(screen.getByText("stoneware", { selector: "strong" })).toBe(drawn);
  });
});

describe("triage's suggested home", () => {
  it("offers the project and tags its similar notes share, and S moves it there", async () => {
    await start();
    const home = await screen.findByLabelText("Suggested home");
    expect(home.textContent).toContain("Pottery");
    expect(home.textContent).toContain("#studio");
    await act(async () => fireEvent.click(within(home).getByRole("button", { name: /#studio/ })));
    await waitFor(async () => expect((await vault.read("inbox/test-kiln.md")).meta.tags).toContain("studio"));
    await act(async () => fireEvent.keyDown(window, { key: "s" }));
    await waitFor(async () => expect((await vault.list()).find((n) => n.title === "Test the new kiln")?.project).toBe("pottery"));
  });

  it("offers nothing when its notes do not agree", async () => {
    // Only one note is like it: one is not enough to go on.
    vault = new MemoryVault({ ...SEED, "projects/pottery/cards/glaze.md": "---\ntitle: Studio rent\ntype: card\n---\nPay by the first.\n" });
    useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
    const cards = (await vault.list()).filter((n) => n.path.startsWith("inbox/"));
    render(<Triage cards={cards} onExit={() => {}} />);
    await screen.findByRole("region", { name: "Sort the Inbox" });
    // Give the similar notes time to come back.
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByLabelText("Suggested home")).toBeNull();
  });
});

describe("triage's held and busy keys", () => {
  it("a held D trashes one card, not the list", async () => {
    await start();
    const trash = vi.fn(() => Promise.resolve<string | null>(null));
    useWorkspace.setState({ trash });
    await act(async () => fireEvent.keyDown(window, { key: "d" }));
    for (let i = 0; i < 3; i++) await act(async () => fireEvent.keyDown(window, { key: "d", repeat: true }));
    expect(trash).toHaveBeenCalledTimes(1);
  });

  it("ignores action keys while an action is still running", async () => {
    await start();
    const trash = vi.fn(() => new Promise<string | null>(() => {}));
    useWorkspace.setState({ trash });
    await act(async () => fireEvent.keyDown(window, { key: "d" }));
    await act(async () => fireEvent.keyDown(window, { key: "d" }));
    expect(trash).toHaveBeenCalledTimes(1);
  });

  it("U brings back the last note after the queue ran empty, and Escape stops there", async () => {
    vault = new MemoryVault({ "inbox/test-kiln.md": SEED["inbox/test-kiln.md"] });
    useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
    render(<Inbox triage />);
    await screen.findByText("1 of 1");
    await act(async () => fireEvent.keyDown(window, { key: "d" }));
    await screen.findByText("Inbox zero");
    await act(async () => fireEvent.keyDown(window, { key: "u" }));
    await screen.findByText("1 of 1");
    await act(async () => fireEvent.keyDown(window, { key: "d" }));
    await screen.findByText("Inbox zero");
    await act(async () => fireEvent.keyDown(window, { key: "Escape" }));
    expect(screen.queryByText("Inbox zero")).toBeNull();
  });

  it("does nothing while a dialog is open", async () => {
    await start();
    const trash = vi.fn(() => Promise.resolve<string | null>(null));
    useWorkspace.setState({ trash });
    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    document.body.append(dialog);
    await act(async () => fireEvent.keyDown(window, { key: "d" }));
    dialog.remove();
    expect(trash).not.toHaveBeenCalled();
  });
});

describe("triage's keys", () => {
  it("leaves keys for another pane, and keys something else took", async () => {
    // Triage in one pane, another pane focused beside it.
    const view = await start();
    const panes = document.createElement("div");
    panes.innerHTML = '<div class="kasten-pane"></div><div class="kasten-pane is-focused"></div>';
    document.body.append(panes);
    panes.firstElementChild!.append(view.container);
    await act(async () => fireEvent.keyDown(window, { key: "d" }));
    expect((await vault.list()).some((n) => n.path === "inbox/test-kiln.md")).toBe(true);
    // In the focused pane, a key another handler took is left alone too.
    panes.firstElementChild!.classList.add("is-focused");
    panes.lastElementChild!.classList.remove("is-focused");
    const taken = new KeyboardEvent("keydown", { key: "d", cancelable: true });
    taken.preventDefault();
    await act(async () => void window.dispatchEvent(taken));
    expect((await vault.list()).some((n) => n.path === "inbox/test-kiln.md")).toBe(true);
    // A free key in its own pane is triage's.
    await act(async () => fireEvent.keyDown(window, { key: "d" }));
    await waitFor(async () => expect((await vault.list()).some((n) => n.path === "inbox/test-kiln.md")).toBe(false));
    panes.remove();
  });
});

describe("the Inbox's triage", () => {
  it("goes on when its tab is hidden and shown again, and stays stopped once it was", async () => {
    vault = new MemoryVault(SEED);
    useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
    const tab = (shown: boolean, triage: boolean) => (
      <Activity mode={shown ? "visible" : "hidden"}>
        <Inbox triage={triage} />
      </Activity>
    );
    const view = render(tab(true, false));
    const away = (triage: boolean) => {
      view.rerender(tab(false, triage));
      view.rerender(tab(true, triage));
    };
    const going = () => screen.queryByRole("region", { name: "Sort the Inbox" }) !== null;
    fireEvent.click(screen.getByRole("button", { name: "Sort the inbox (1)" }));
    expect(going()).toBe(true);
    away(false);
    expect(going()).toBe(true);

    // Going to its triage from elsewhere starts it, whatever it was doing.
    view.rerender(tab(true, true));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(going()).toBe(false);
    away(true);
    expect(going()).toBe(false);
    view.rerender(tab(true, false));
    view.rerender(tab(true, true));
    expect(going()).toBe(true);
  });
});
