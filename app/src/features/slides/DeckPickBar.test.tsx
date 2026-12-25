// Several decks at once from the bar: their links, and each as a file, with a count, a way to stop, and the one that failed by its name.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { DeckEngine, loadSlides } from "@kasten-slides/wasm";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeckInfo, VaultClient } from "../../lib/vault/types";
import { type ListKeys, useListKeys } from "../../ui/useListKeys";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { exportDecks } from "./deck-export";
import { DeckPickBar } from "./DeckPickBar";

beforeAll(async () => {
  await loadSlides(await readFile(join(import.meta.dirname, "../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
});

let vault: MemoryVault;
let client: VaultClient;
let decks: DeckInfo[];
const saved: { name: string; bytes: Uint8Array }[] = [];
const texts = () => useWorkspace.getState().toasts.map(({ text }) => text);

function textOf(title: string): string {
  const engine = DeckEngine.create(title, "Light", 1);
  const text = engine.save();
  engine.dispose();
  return text;
}

beforeEach(async () => {
  localStorage.clear();
  saved.length = 0;
  vault = new MemoryVault({});
  client = vault as unknown as VaultClient;
  for (const title of ["One", "Two", "Three"]) await vault.createDeck(title, null, textOf(title));
  decks = await vault.decks();
  vi.spyOn(vault, "saveDownload").mockImplementation(async (name, bytes) => {
    saved.push({ name, bytes });
    return `/home/me/Downloads/${name}`;
  });
  useWorkspace.setState({ client, notes: [], toasts: [] });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const running = () => new AbortController().signal;
/** Makes the deck called `title` one that cannot be read. */
function breakDeck(title: string): void {
  const read = vault.deck.bind(vault);
  const { path } = decks.find((deck) => deck.title === title)!;
  vi.spyOn(vault, "deck").mockImplementation((asked) => (asked === path ? Promise.reject(new Error("held open")) : read(asked)));
}

describe("saving several decks as files", () => {
  it("makes a PowerPoint file of each, changes none of them, and says where they are", async () => {
    const before = await Promise.all(decks.map(({ path }) => vault.deck(path)));
    const steps: string[] = [];
    const done = await exportDecks(client, decks, "pptx", { signal: running(), progress: (now, total) => steps.push(`${now}/${total}`) });
    expect(saved.map(({ name }) => name).sort()).toEqual(["One.pptx", "Three.pptx", "Two.pptx"]);
    // A PowerPoint file is a zip file.
    for (const { bytes } of saved) expect([...bytes.slice(0, 2)]).toEqual([0x50, 0x4b]);
    expect(steps).toEqual(["1/3", "2/3", "3/3"]);
    expect(done.text).toMatch(/^Saved 3 decks as PowerPoint in \/home\/me\/Downloads/);
    expect(done.unfinished).toBeUndefined();
    expect(await Promise.all(decks.map(({ path }) => vault.deck(path)))).toEqual(before);
  });

  it("names the one that failed and why, and goes on with the others", async () => {
    breakDeck("Three");
    const done = await exportDecks(client, decks, "pptx", { signal: running() });
    expect(saved).toHaveLength(2);
    expect(done.text).toContain("Saved 2 decks as PowerPoint");
    expect(done.text).toContain("; “Three” could not be: held open");
    expect(done.unfinished).toBe(true);
  });

  it("says that nothing was saved when none could be", async () => {
    vi.spyOn(vault, "deck").mockRejectedValue(new Error("held open"));
    expect(await exportDecks(client, decks, "pdf", { signal: running() })).toEqual({ text: "Not exported: “One”, “Three” and “Two”: held open", failed: true, unfinished: true });
  });

  it("stops when it is cancelled and keeps the files there are", async () => {
    const job = new AbortController();
    const done = await exportDecks(client, decks, "pptx", { signal: job.signal, progress: (now) => now === 2 && job.abort() });
    expect(saved).toHaveLength(1);
    expect(done).toEqual({ text: "The export was cancelled. 1 of 3 decks were saved", unfinished: true });
  });
});

describe("the bar", () => {
  let keys: ListKeys;
  function Bar() {
    keys = useListKeys({ rows: decks.map(({ path }) => path), pickable: true });
    return <DeckPickBar keys={keys} byPath={new Map(decks.map((deck) => [deck.path, deck]))} projects={[]} moving={false} onMoving={() => {}} />;
  }
  const open = () => {
    render(<Bar />);
    act(() => keys.pickAll());
  };
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

  it("copies a link to each deck, to paste into a page", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    open();
    press("Copy links");
    await waitFor(() => expect(texts()).toEqual(["Copied the links to 3 decks"]));
    expect(writeText).toHaveBeenCalledWith("[[library/one.deck]]\n[[library/three.deck]]\n[[library/two.deck]]");
    Reflect.deleteProperty(navigator, "clipboard");
  });

  it("exports the picked decks, counts them, and can be stopped; what was not done stays picked", async () => {
    let go = () => {};
    vi.spyOn(vault, "saveDownload").mockImplementation((name) => new Promise((resolve) => (go = () => resolve(`/d/${name}`))));
    open();
    press("Export");
    fireEvent.click(await screen.findByRole("menuitem", { name: "As PowerPoint" }));
    await waitFor(() => expect(screen.getByText("Exporting 1 of 3…", { selector: ".ui-pickbar-count" })).toBeTruthy());
    expect((screen.getByRole("button", { name: "Duplicate" }) as HTMLButtonElement).disabled).toBe(true);
    press("Cancel");
    await act(async () => go());
    await waitFor(() => expect(texts()[0]).toMatch(/^The export was cancelled\./));
    expect(keys.state.picked.size).toBe(3);
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  });
});
