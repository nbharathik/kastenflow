// Writing an item into the journal never loses its words: they are written
// there before the item goes, and Undo has the item back before they are taken
// off the page again.

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { dayFrom } from "../../lib/dates";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { undoLast } from "../workspace/undo";
import { intoJournal } from "./finishing";
import { entryOf, withoutEntry } from "./to-journal";

const TODAY = dayFrom(0);
const DAY = `journal/${TODAY.slice(0, 4)}/${TODAY}.md`;
const HEAD = `---\nid: day\ntitle: ${TODAY}\ntype: journal\n---\n`;

let vault: MemoryVault;
const state = () => useWorkspace.getState();
const bodyOf = async (path: string) => (await vault.read(path)).text.split("---\n").slice(2).join("---\n");
const paths = async () => (await vault.list()).map((n) => n.path);

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault({
    [DAY]: `${HEAD}Morning.\n`,
    "inbox/kiln.md": "---\nid: kiln\ntitle: Kiln\ntype: card\ntags: [capture]\n---\nCone **six**.\n\n- slow\n",
    "inbox/two.md": "---\nid: two\ntitle: Two\ntype: card\n---\n",
  });
  useWorkspace.setState({ toasts: [] });
  await state().connect({ client: vault });
});
afterEach(() => vi.restoreAllMocks());

it("writes the words at the end of today, then the item goes, and one Undo takes both back", async () => {
  const before = (await vault.read("inbox/kiln.md")).text;
  await intoJournal(["inbox/kiln.md"]);
  expect(await bodyOf(DAY)).toBe("Morning.\nKiln\n\nCone **six**.\n\n- slow\n");
  expect(await paths()).not.toContain("inbox/kiln.md");
  await undoLast();
  expect((await vault.read("inbox/kiln.md")).text).toBe(before);
  expect(await bodyOf(DAY)).toBe("Morning.\n");
});

it("leaves the item alone when the journal cannot be written", async () => {
  // The window's client passes the call on to this one.
  vi.spyOn(vault, "journalAppend").mockRejectedValue(new Error("The disk is full"));
  await state().connect({ client: vault });
  await intoJournal(["inbox/kiln.md"]);
  expect(await paths()).toContain("inbox/kiln.md");
  expect(state().toasts.at(-1)).toMatchObject({ failed: true, text: expect.stringContaining("The disk is full") });
});

it("says so when the item could not go, and Undo takes the words off the page only", async () => {
  vi.spyOn(vault, "trash").mockRejectedValue(new Error("Held open"));
  await state().connect({ client: vault });
  await intoJournal(["inbox/kiln.md"]);
  expect(await paths()).toContain("inbox/kiln.md");
  expect(await bodyOf(DAY)).toContain("Cone **six**.");
  expect(state().toasts.some((t) => t.failed && t.text.includes("still in the Inbox") && t.text.includes("Held open"))).toBe(true);
  await undoLast();
  expect(await bodyOf(DAY)).toBe("Morning.\n");
  expect(await paths()).toContain("inbox/kiln.md");
});

it("keeps what was written in the journal since", async () => {
  await intoJournal(["inbox/kiln.md"]);
  const day = await vault.read(DAY);
  await vault.saveBody(DAY, `${await bodyOf(DAY)}\nEvening.\n`, day.hash);
  await undoLast();
  expect(await bodyOf(DAY)).toBe("Morning.\n\nEvening.\n");
  expect(await paths()).toContain("inbox/kiln.md");
});

it("leaves the words in both places when they were changed in the journal", async () => {
  await intoJournal(["inbox/kiln.md"]);
  const day = await vault.read(DAY);
  await vault.saveBody(DAY, (await bodyOf(DAY)).replace("six", "ten"), day.hash);
  await undoLast();
  expect(await bodyOf(DAY)).toContain("Cone **ten**.");
  expect(await bodyOf("inbox/kiln.md")).toContain("Cone **six**.");
});

it("writes several in the order they were caught, with one Undo", async () => {
  await intoJournal(["inbox/two.md", "inbox/kiln.md"]);
  expect(await bodyOf(DAY)).toMatch(/^Morning\.\nKiln[^]*slow\nTwo\n$/);
  await undoLast();
  expect(await bodyOf(DAY)).toBe("Morning.\n");
  expect(await paths()).toEqual(expect.arrayContaining(["inbox/kiln.md", "inbox/two.md"]));
});

it("names the page a capture was kept from, and does not say a title twice", async () => {
  const [note] = await vault.notesAt(["inbox/kiln.md"]);
  expect(entryOf({ ...note!, props: { url: "https://example.com/a(b)" } }, "Text")).toBe("[Kiln](https://example.com/a%28b%29)\n\nText");
  expect(entryOf({ ...note!, title: "Buy glaze…" }, "Buy glaze and a brush\n")).toBe("Buy glaze and a brush");
  expect(withoutEntry("A\r\n\r\nOne\r\nTwo\r\n", "One\nTwo")).toBe("A\r\n");
});
