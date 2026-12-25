// The line under a page: when it asks, when it holds still, and what its
// buttons write.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { BelongsHere as InPage } from "../workspace/page/page-parts";
import { usePrefs } from "../workspace/prefs";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { undoLast } from "../workspace/undo";
import { BelongsHere } from "./BelongsHere";
import { QUIET_MS } from "./belongs";
import { useTurnedDown } from "./turned-down";

const PAGE = "library/page.md";
const TIDES = "library/tides.md";
const file = (title: string, body: string) => `---\nid: ${title}\ntitle: ${title}\n---\n${body}`;

let vault: MemoryVault;
let text: string;
let heard: Set<() => void>;
const body = { get: () => text, set() {}, subscribe: (one: () => void) => (heard.add(one), () => void heard.delete(one)) };

async function open(extra: { locked?: boolean } = {}) {
  vault = new MemoryVault({ [PAGE]: file("Page", "Text.\n"), [TIDES]: file("Tides", "Sea.\n"), "library/moon.md": file("Moon", "Sky.\n") });
  await useWorkspace.getState().connect({ client: vault });
  const client = useWorkspace.getState().client!;
  const related = vi.spyOn(client, "related").mockResolvedValue(
    [[TIDES, "Tides"], ["library/moon.md", "Moon"]].map(([path, title]) => ({ path: path!, title: title!, icon: null, shared: ["tide", "moon", "salt"], linked: false })),
  );
  const note = { ...noteAt(useWorkspace.getState().notes, PAGE)!, ...extra };
  const Page = () => {
    const root = { current: document.querySelector<HTMLDivElement>(".kasten-page-body") };
    return <BelongsHere note={note} client={client} body={body} root={root} />;
  };
  const host = document.createElement("div");
  host.innerHTML = `<div class="kasten-page"><div class="kasten-page-body"><textarea aria-label="Text"></textarea><div class="line"></div></div></div>`;
  document.body.append(host);
  vi.useFakeTimers();
  render(<Page />, { container: host.querySelector<HTMLElement>(".line")! });
  return { client, related, note };
}
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const line = () => screen.queryByRole("region", { name: "Pages that may belong here" });
const bodyNow = async () => splitFrontmatter((await vault.read(PAGE)).text).body;

beforeEach(() => {
  localStorage.clear();
  text = "Text.\n";
  heard = new Set();
  usePrefs.getState().set({ comeBack: true });
  useTurnedDown.setState({ pairs: new Set() });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("when it comes", () => {
  it("asks once, after the page has been open and quiet, and says which words are shared", async () => {
    const { related } = await open();
    await pass(1900);
    expect(related).not.toHaveBeenCalled();
    await pass(200);
    expect(line()).not.toBeNull();
    expect(screen.getByRole("button", { name: "Tides" }).title).toBe("Tides: shares tide, moon and salt");
    await pass(120_000);
    expect(related).toHaveBeenCalledTimes(1);
  });

  it("never comes while somebody types, nor within five seconds of a key", async () => {
    const { related } = await open();
    for (let i = 0; i < 20; i++) {
      fireEvent.keyDown(screen.getByLabelText("Text"), { key: "a" });
      await pass(1000);
    }
    expect(related).not.toHaveBeenCalled();
    await pass(QUIET_MS - 1100);
    expect(line()).toBeNull();
    await pass(200);
    expect(line()).not.toBeNull();
  });

  it("holds back an answer that comes while somebody types", async () => {
    const { related } = await open();
    let answer: (found: never[]) => void = () => {};
    const found = await related.getMockImplementation()!(PAGE, 12);
    related.mockReturnValue(new Promise((done) => (answer = done)));
    await pass(2100);
    fireEvent.keyDown(screen.getByLabelText("Text"), { key: "a" });
    answer(found as never[]);
    await pass(QUIET_MS - 100);
    expect(line()).toBeNull();
    await pass(200);
    expect(line()).not.toBeNull();
  });

  it("does not change while somebody writes a link by hand, and leaves the page out once it is quiet", async () => {
    await open();
    await pass(2100);
    text = "Text. [[Tides]]\n";
    act(() => heard.forEach((one) => one()));
    await pass(QUIET_MS - 100);
    expect(screen.queryByRole("button", { name: "Tides" })).not.toBeNull();
    await pass(200);
    expect(screen.queryByRole("button", { name: "Tides" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Moon" })).not.toBeNull();
  });

  it("does nothing in a hidden window", async () => {
    const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const { related } = await open();
    await pass(60_000);
    expect(related).not.toHaveBeenCalled();
    hidden.mockRestore();
    document.dispatchEvent(new Event("visibilitychange"));
    await pass(2100);
    expect(line()).not.toBeNull();
  });
});

describe("its buttons", () => {
  it("Link writes both links under one heading, each with one call, and Undo takes them out", async () => {
    const { client } = await open();
    const append = vi.spyOn(client, "append");
    await pass(2100);
    fireEvent.click(screen.getByRole("button", { name: "Link Tides" }));
    expect(screen.queryByRole("button", { name: "Tides" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Link Moon" }));
    await pass(100);
    expect(line()).toBeNull();
    expect(append).toHaveBeenCalledTimes(2);
    expect(await bodyNow()).toBe("Text.\n\n## Related\n\n- [[Tides]]\n- [[Moon]]\n");
    await act(() => undoLast());
    expect(await bodyNow()).toBe("Text.\n\n## Related\n\n- [[Tides]]\n");
    await act(() => undoLast());
    expect(await bodyNow()).toBe("Text.\n");
    expect(screen.queryByRole("button", { name: "Tides" })).not.toBeNull();
  });

  it("Undo keeps what was written since", async () => {
    await open();
    await pass(2100);
    fireEvent.click(screen.getByRole("button", { name: "Link Tides" }));
    await pass(100);
    const now = await vault.read(PAGE);
    await vault.saveBody(PAGE, `New words.\n\n${splitFrontmatter(now.text).body}`, now.hash);
    await act(() => undoLast());
    expect(await bodyNow()).toBe("New words.\n\nText.\n");
  });

  it("a link that could not be written comes back to be tried again", async () => {
    const { client } = await open();
    vi.spyOn(client, "append").mockRejectedValue(new Error("The file is held open"));
    await pass(2100);
    fireEvent.click(screen.getByRole("button", { name: "Link Tides" }));
    await pass(100);
    expect(screen.queryByRole("button", { name: "Tides" })).not.toBeNull();
    expect(useWorkspace.getState().toasts.at(-1)?.text).toContain("held open");
  });

  it("Not this one is remembered, and can be undone", async () => {
    await open();
    await pass(2100);
    fireEvent.click(screen.getByRole("button", { name: "Not this one: Tides" }));
    expect(screen.queryByRole("button", { name: "Tides" })).toBeNull();
    expect(useTurnedDown.getState().pairs.size).toBe(1);
    await act(() => undoLast());
    expect(screen.queryByRole("button", { name: "Tides" })).not.toBeNull();
  });

  it("a locked page has no Link", async () => {
    await open({ locked: true });
    await pass(2100);
    expect(screen.queryByRole("button", { name: "Tides" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Link Tides" })).toBeNull();
  });

  it("Turn off is kept, and the page then has no line and asks nothing", async () => {
    const { client, note, related } = await open();
    await pass(2100);
    fireEvent.click(screen.getByRole("button", { name: "More about these pages" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Turn off" }));
    expect(JSON.parse(localStorage.getItem("kasten.prefs")!).comeBack).toBe(false);
    cleanup();
    related.mockClear();
    render(<InPage note={note} client={client} body={body} root={{ current: null }} />);
    await pass(10_000);
    expect(related).not.toHaveBeenCalled();
    expect(line()).toBeNull();
  });
});
