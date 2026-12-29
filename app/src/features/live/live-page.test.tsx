// An open page that something else writes to: the editor stays the same one,
// typed words are never lost, and the file always has a whole page.

import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { NotePage } from "../workspace/page/NotePage";
import { filesChanged, flushPath } from "../workspace/page/open-page";
import { writeUnsavedNow } from "../workspace/page/unsaved";
import { useWorkspace } from "../workspace/store";
import { useSuggestionStore } from "../suggestions/store";
import { useLive } from "./store";

const PATH = "library/plan.md";
const BLOCKS = ["Alpha line", "Beta line", "Gamma line", "Delta line", "Omega line"];
const TEXT = `---\nid: 01K5Y2WE1C0MELIVE000000001\ntitle: Plan\nunknown:   kept\n---\n${BLOCKS.join("\n\n")}\n`;
const LONG = { timeout: 20_000 };

let vault: MemoryVault;
const editor = () => screen.getByTestId("page-editor");
const prose = () => editor().querySelector<HTMLElement>(".ProseMirror")!;
const file = async () => (await vault.read(PATH)).text;
/** The file without the time of its last save, which each save writes. */
const unstamped = async () => (await file()).replace(/^updated:.*\n/m, "");
const bodyNow = async () => splitFrontmatter(await file()).body;
const wait = (ms: number) => act(async () => void (await new Promise((done) => setTimeout(done, ms))));

/** Something else writes `change` of the file's own newest body. */
async function outside(change: (body: string) => string): Promise<void> {
  const note = await vault.read(PATH);
  await vault.saveBody(PATH, change(splitFrontmatter(note.text).body), note.hash);
  act(() => filesChanged([PATH]));
}

/** Types at the end of the block that starts with `word`. */
async function type(word: string, words: string): Promise<void> {
  const block = [...prose().querySelectorAll("p")].find((p) => p.textContent!.startsWith(word))!;
  const text = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let last: Text | null = null;
  // What is only drawn over the page, such as words that are suggested, is not written in.
  while (text.nextNode()) if (!text.currentNode.parentElement!.closest(".ProseMirror-widget")) last = text.currentNode as Text;
  await act(async () => {
    prose().focus();
    document.getSelection()!.collapse(last, last!.length);
    document.dispatchEvent(new Event("selectionchange"));
    last!.insertData(last!.length, words);
    document.getSelection()!.collapse(last, last!.length);
    await new Promise((done) => setTimeout(done, 5));
  });
}

beforeEach(async () => {
  localStorage.clear();
  useLive.setState({ came: {} });
  useSuggestionStore.setState({ waiting: [], decided: {}, hidden: new Set() });
  vault = new MemoryVault({ [PATH]: TEXT });
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.getState().openPath(PATH);
  render(<NotePage client={vault} path={PATH} />);
  await screen.findByTestId("page-editor", {}, LONG);
  await expect.poll(() => editor().textContent, LONG).toContain("Omega line");
});
afterEach(() => {
  cleanup();
  writeUnsavedNow();
});

describe("an open page that something else writes to", () => {
  it("takes the change into the same editor, and gives the old bytes back on Undo", async () => {
    const was = prose();
    const alpha = prose().querySelector("p");
    await outside((body) => body.replace("Gamma line", "Gamma *new* line"));
    await expect.poll(() => editor().textContent, LONG).toContain("Gamma new line");
    expect(prose()).toBe(was);
    expect(prose().querySelector("p")).toBe(alpha);
    const undo = await screen.findByRole("button", { name: "Undo" }, LONG);
    expect(screen.getByRole("region", { name: "Changes to this page" }).textContent).toContain("1 block changed outside KastenFlow");
    act(() => undo.click());
    await flushPath(PATH);
    expect(await unstamped()).toBe(TEXT);
  });

  it("holds back what touches the block being written in, and offers it once the person goes on there", async () => {
    await type("Beta", " typed");
    await wait(900);
    await outside((body) => body.replace("Beta line typed", "Beta other").replace("Delta line", "Delta new"));
    await expect.poll(() => editor().textContent, LONG).toContain("Delta new");
    expect(editor().textContent).toContain("Beta line typed");
    expect(await bodyNow()).toContain("Beta other");
    await type("Beta", " more");
    await wait(900);
    expect(await bodyNow()).toBe("Alpha line\n\nBeta line typed more\n\nGamma line\n\nDelta new\n\nOmega line\n");
  });

  it("gathers what two agents change, and takes all of it back at once", async () => {
    for (const [client, from, to] of [["claude-code", "Alpha line", "Alpha one"], ["codex", "Omega line", "Omega two"]] as const) {
      await vault.agentEdit({ client, session: client }, PATH, (await bodyNow()).replace(from, to));
      act(() => filesChanged([PATH]));
      await expect.poll(() => editor().textContent, LONG).toContain(to);
    }
    await expect.poll(() => screen.queryByRole("region", { name: "Changes to this page" })?.textContent, LONG).toContain("Claude and Codex changed 2 blocks");
    act(() => within(screen.getByRole("region", { name: "Changes to this page" })).getByRole("button", { name: "Undo" }).click());
    await flushPath(PATH);
    expect(await unstamped()).toBe(TEXT);
  });

  it("leaves no mark of the agent on what is the person's own again after Undo", async () => {
    const marked = () => [...editor().querySelectorAll(".kasten-agent-block")].map((one) => one.textContent);
    vault.addVersions({ [PATH]: [{ id: "01K5Y2WE1C0MELIVE000000002", time: 1, summary: "create: Plan", text: TEXT }] });
    await vault.agentEdit({ client: "claude-code", session: "claude-code" }, PATH, (await bodyNow()).replace("Alpha line", "Alpha one"));
    act(() => filesChanged([PATH]));
    await expect.poll(marked, { timeout: 5_000 }).toEqual(["Alpha one"]);
    const bar = await screen.findByRole("region", { name: "Changes to this page" }, { timeout: 5_000 });
    act(() => within(bar).getByRole("button", { name: "Undo" }).click());
    await expect.poll(marked, { timeout: 5_000 }).toEqual([]);
    await wait(600);
    expect(marked()).toEqual([]);
  });

  it("reaches a page that is open in two places, and is counted once", async () => {
    const other = render(<NotePage client={vault} path={PATH} />);
    const texts = () => screen.getAllByTestId("page-editor").map((one) => one.textContent);
    await expect.poll(() => texts().filter((text) => text!.includes("Omega line")).length, LONG).toBe(2);
    await outside((body) => body.replace("Gamma line", "Gamma new"));
    await expect.poll(() => texts().every((text) => text!.includes("Gamma new")), LONG).toBe(true);
    expect(useLive.getState().came[PATH]!.steps).toHaveLength(1);
    const undo = await screen.findAllByRole("button", { name: "Undo" }, LONG);
    act(() => undo[0]!.click());
    await flushPath(PATH);
    await expect.poll(() => texts().every((text) => text!.includes("Gamma line")), LONG).toBe(true);
    expect(await unstamped()).toBe(TEXT);
    other.unmount();
  });

  it("loses nothing typed, whatever comes meanwhile", async () => {
    let seed = 11;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const typed: string[] = [];
    for (let i = 0; i < 40; i++) {
      if (random(3) > 0) {
        const word = `t${i}x`;
        typed.push(word);
        await type(BLOCKS[random(3)]!.split(" ")[0]!, ` ${word}`);
      } else {
        const how = random(3);
        await outside((body) =>
          how === 0 ? `${body}\nAgent wrote ${i}\n` : how === 1 ? body.replace(/Delta line\S*/, `Delta line${i}`) : body.replace("Beta line", `Beta line a${i}`),
        );
      }
      await wait(random(4) * 90);
      // The file is always a whole page: its header and each block are there.
      const text = await unstamped();
      expect(text.startsWith(TEXT.slice(0, TEXT.indexOf("Alpha")))).toBe(true);
      for (const block of BLOCKS) expect(text).toContain(block.split(" ")[0]);
    }
    await wait(700);
    await flushPath(PATH);
    const end = await file();
    for (const word of typed) expect(end).toContain(word);
    expect((await vault.list()).filter((note) => note.path.includes("(conflict"))).toEqual([]);
  }, 60_000);
});
