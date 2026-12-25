// Writing in a page while something else writes in it too: an agent, another
// pane, a page it links to that is renamed. The page is not started again for
// it, so no key is without a text to go to, and everything typed is in the file.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import type { VaultClient } from "../../../lib/vault/types";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { NotePage } from "./NotePage";
import { filesChanged } from "./open-page";
import { mergeWords } from "./merge-words";

const ALPHA = "library/alpha.md";
const BETA = "library/beta.md";
const SEED = {
  [ALPHA]: "---\nid: 01K5Y2WE1C0ME000000000001\ntitle: Alpha\n---\nFirst line\n\nSecond line\n",
  [BETA]: "---\nid: 01K5Y2WE1C0ME000000000002\ntitle: Beta\n---\nSee [[Alpha]] for more\n",
};

let vault: MemoryVault;
let client: VaultClient;

const text = () => document.querySelector<HTMLElement>(".ProseMirror")!;
const file = async (path: string) => (await vault.read(path)).text;
const wait = (ms: number) => act(async () => void (await new Promise((done) => setTimeout(done, ms))));

async function open(path: string, words: string): Promise<HTMLElement> {
  render(<NotePage client={client} path={path} />);
  await expect.poll(() => screen.queryByTestId("page-editor")?.textContent, { timeout: 20_000 }).toContain(words);
  return text();
}

/** Types at the end of the text node that ends in `after`, as keys do: into the page itself, wherever that is by now. */
async function type(after: string, more: string): Promise<void> {
  const walk = document.createTreeWalker(text(), NodeFilter.SHOW_TEXT);
  let at: Text | null = null;
  while (walk.nextNode()) if ((walk.currentNode as Text).data.endsWith(after)) at = walk.currentNode as Text;
  await act(async () => {
    at!.data += more;
    await Promise.resolve();
  });
}

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
  await useWorkspace.getState().connect({ client: vault });
  client = useWorkspace.getState().client!;
});
afterEach(cleanup);

it("an agent adds lines while a line is written: the text stays the same one, and has both", async () => {
  const page = await open(ALPHA, "Second line");
  let typed = "First line";
  for (const [n, word] of ["one", " two", " three", " four", " five", " six"].entries()) {
    await type(typed, word);
    typed += word;
    if (n % 2 === 0) {
      await vault.append(ALPHA, `Added ${n}`);
      act(() => filesChanged([ALPHA]));
      await wait(n * 60);
    }
  }
  await wait(700);
  expect(text()).toBe(page);
  expect(page.textContent).toBe(`${typed}Second lineAdded 0Added 2Added 4`);
  expect(await file(ALPHA)).toContain(`${typed}\n\nSecond line\n\nAdded 0\n\nAdded 2\n\nAdded 4\n`);
  expect((await vault.list()).length).toBe(2);
});

it("a change nobody told of is joined when the page is saved, and writing goes on in the same text", async () => {
  const page = await open(ALPHA, "Second line");
  await type("First line", ", typed");
  await vault.append(ALPHA, "Added");
  await wait(600);
  await type("typed", " and more");
  await wait(600);
  expect(text()).toBe(page);
  expect(await file(ALPHA)).toContain("First line, typed and more\n\nSecond line\n\nAdded\n");
  // Told beside the page, with a way to take it back.
  expect((await screen.findByRole("region", { name: "Changes to this page" })).textContent).toContain("1 block changed outside KastenFlow");
});

it("a page it links to is renamed while the line with the link is written: both are in that line, with no copy", async () => {
  const page = await open(BETA, "for more");
  await type(" for more", " typed");
  let renamed!: Promise<unknown>;
  act(() => void (renamed = useWorkspace.getState().rename(ALPHA, "Gamma")));
  await type(" typed", " and more");
  await act(async () => void (await renamed));
  await type(" and more", " words");
  await wait(700);
  expect(text()).toBe(page);
  expect(await file(BETA)).toContain("See [[Gamma]] for more typed and more words\n");
  expect((await vault.list()).filter((n) => n.path.includes("conflict"))).toEqual([]);
});

it("another title, icon and layout from outside show without starting the text again", async () => {
  const page = await open(ALPHA, "Second line");
  await act(async () => {
    await vault.setMeta(ALPHA, "icon", "🌍");
    await vault.setMeta(ALPHA, "width", "full");
    filesChanged([ALPHA]);
  });
  await expect.poll(() => document.querySelector(".kasten-page-icon")?.textContent).toBe("🌍");
  await expect.poll(() => document.querySelector(".kasten-page.is-full-width")).not.toBeNull();
  expect(text()).toBe(page);
});

it("words are joined in a line that both changed, when they are not the same words", () => {
  expect(mergeWords("a\nSee [[A]] now\nb\n", "a\nSee [[A]] now, typed\nb\n", "a\nSee [[B]] now\nb\nc\n")).toBe("a\nSee [[B]] now, typed\nb\nc\n");
  expect(mergeWords("One\n", "One, typed\n", "One, from elsewhere\n")).toBeNull();
  expect(mergeWords("One two three\n", "One two and three\n", "Other\n")).toBeNull();
  expect(mergeWords("\nx y\n", "\nx y z\n", "\nw y\n")).toBe("\nw y z\n");
});
