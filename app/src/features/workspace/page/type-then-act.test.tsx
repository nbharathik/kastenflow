// Something typed, and at once something else that writes, moves, copies or hands
// on the page: the last moments of typing are in the editor alone then (it reports
// after a short pause), so they are collected and saved first. Both changes are in
// the file, no copy is made, and the page goes on showing the words.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Highlight, VaultClient } from "../../../lib/vault/types";
import { writeProps } from "../../calendar/write";
import type { ChatClient } from "../../chat/client";
import { savedFirst } from "../../chat/saved-first";
import type { ChatRequest } from "../../chat/types";
import { addTodo, tickTask } from "../../dashboard/todo-actions";
import { addQuotation } from "../../sources/compare/insert-highlight";
import { quoteBlock } from "../../sources/compare/pages";
import { linkIn } from "../../panel/links/LinksTab";
import { setValue } from "../../tags/actions";
import { runBatchChanges } from "../../tags/views/table/bulk-run";
import { nestNote } from "../placing";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { NotePage } from "./NotePage";
import { flushPath } from "./open-page";
import { copyAsMarkdown } from "./page-file";

const PATH = "library/welcome.md";
const SEED = {
  [PATH]: "---\nid: 01K5Y2WE1C0ME000000000001\ntitle: Welcome\ntags: [task]\n---\nGetting around\n\n- [ ] Water the plants\n\nAs the Atlas says\n",
  "library/atlas.md": "---\nid: 01K5Y2WE1C0ME000000000002\ntitle: Atlas\n---\nMaps\n",
  "projects/trip/_project.md": "---\nid: 01K5Y2WE1C0ME000000000003\ntitle: Trip\ntype: project\n---\nThe big trip\n",
};

let vault: MemoryVault;
let client: VaultClient;

/** Opens the page and types " town" at the end of its first line, as typing does: the editor has it, nothing else yet. */
async function openAndType(): Promise<HTMLElement> {
  render(<NotePage client={client} path={PATH} />);
  const editor = await screen.findByTestId("page-editor", {}, { timeout: 20_000 });
  await expect.poll(() => editor.textContent, { timeout: 20_000 }).toContain("Getting around");
  const line = editor.querySelector(".ProseMirror p")!.firstChild as Text;
  await act(async () => {
    line.data = "Getting around town";
    await Promise.resolve();
  });
  return editor;
}

const textAt = async (path: string) => (await vault.read(path)).text;
const paths = async () => (await vault.list()).map((n) => n.path).filter((path) => path.startsWith("library/"));
const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  client = useWorkspace.getState().client!;
  useWorkspace.getState().openPath(PATH);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** What is done, and what the page's file has after it besides the typing. */
const WRITES: [string, () => Promise<unknown>, string][] = [
  [
    "a to-do ticked in a list",
    async () => tickTask((await vault.tasks()).find((t) => t.path === PATH)!),
    "- [x] Water the plants",
  ],
  ["a to-do added from the dashboard", () => addTodo(PATH, "Feed the cat"), "- [ ] Feed the cat"],
  ["a day dragged in the calendar", () => writeProps(client, PATH, { due: "2026-10-03" }), "due: 2026-10-03"],
  ["a value set in a table", () => setValue(PATH, "due", "2026-10-04"), "due: 2026-10-04"],
  [
    "a bulk edit of a table",
    () => {
      vi.spyOn(vault, "runBatch").mockImplementation(async () => {
        await vault.updateProps(PATH, { due: "2026-10-05" });
        return { changes: 1, results: [], commit: null };
      });
      return runBatchChanges([{ kind: "update_props", path: PATH, props: { due: "2026-10-05" } }], "due", [PATH]);
    },
    "due: 2026-10-05",
  ],
  ["a mention made a link from another page", async () => linkIn(client, PATH, (await vault.read("library/atlas.md")).meta), "[[Atlas]]"],
  [
    "a quotation put in from a paper",
    () => addQuotation(PATH, { about: "Atlas", markdown: quoteBlock({ key: null, label: "Atlas", title: "Atlas", source: "assets/atlas.pdf" }, { id: "h1", page: 3, text: "Here be dragons", color: "yellow" } as unknown as Highlight) }),
    "Here be dragons",
  ],
  ["tags changed from a list", () => client.setTags(PATH, ["urgent"], []), "urgent"],
];

describe("typing, and at once", () => {
  it.each(WRITES)("%s: both are in the file, and the page still shows the words", async (_what, run, also) => {
    await openAndType();
    await act(async () => void (await run()));

    await expect.poll(() => textAt(PATH)).toContain(also);
    expect(await textAt(PATH)).toContain("Getting around town");
    // The page is not started again without the words, whatever it took in.
    const shown = () => screen.getByTestId("page-editor").textContent;
    await act(async () => void (await new Promise((done) => setTimeout(done, 100))));
    expect(shown()).toContain("Getting around town");
    expect(await paths()).toEqual(["library/atlas.md", PATH]);
    expect(toasts().filter((t) => t.includes("outside KastenFlow"))).toEqual([]);
  });

  it("copied as Markdown: the copy has the words", async () => {
    await openAndType();
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await act(async () => void (await copyAsMarkdown((await vault.read(PATH)).meta)));
    expect(writeText.mock.calls[0]?.[0]).toContain("Getting around town");
  });

  /** Where the page is after each of these, and the page's text there. */
  const PLACES: [string, () => Promise<unknown>, () => Promise<string>][] = [
    ["renamed from a list", () => useWorkspace.getState().rename(PATH, "Hello"), () => textAt("library/hello.md")],
    ["moved to the inbox", () => client.moveToInbox(PATH), () => textAt("inbox/welcome.md")],
    ["moved to a project", () => useWorkspace.getState().move(PATH, "trip"), async () => textAt((await vault.list()).find((n) => n.title === "Welcome")!.path)],
    ["put inside another page", () => nestNote(PATH, "library/atlas.md"), async () => textAt((await vault.list()).find((n) => n.title === "Welcome")!.path)],
    ["made a card", () => useWorkspace.getState().convert(PATH, "card"), async () => textAt((await vault.list()).find((n) => n.title === "Welcome")!.path)],
    ["duplicated", () => useWorkspace.getState().duplicate(PATH), async () => textAt((await vault.list()).find((n) => n.path !== PATH && n.path.includes("welcome"))!.path)],
    ["moved to the trash", () => useWorkspace.getState().trash(PATH), async () => vault.readTrashed((await vault.listTrash())[0]!.trashed)],
  ];

  it.each(PLACES)("%s: the last words go with the page", async (_what, run, text) => {
    await openAndType();
    await act(async () => void (await run()));
    await expect.poll(text).toContain("Getting around town");
    // Not one word more, or in another place, once everything has come to rest.
    await act(async () => void (await new Promise((done) => setTimeout(done, 700))));
    expect(await text()).toContain("Getting around town");
    expect((await vault.list()).filter((n) => n.path.includes("conflict"))).toEqual([]);
    expect(toasts().filter((t) => /outside KastenFlow|could not/i.test(t))).toEqual([]);
  });

  it("asked about in the chat: the assistant's file has the words", async () => {
    await openAndType();
    let read = "";
    const chat = savedFirst({ send: async () => ((read = await textAt(PATH)), { chat: "1", turn: "1", queued: false }) } as unknown as ChatClient);
    await act(async () => void (await chat.send({} as ChatRequest)));
    expect(read).toContain("Getting around town");
  });
});

describe("a page that cannot be saved", () => {
  it.each([
    ["moved", () => useWorkspace.getState().move(PATH, "trip")],
    ["moved to the trash", () => useWorkspace.getState().trash(PATH)],
    ["renamed", () => useWorkspace.getState().rename(PATH, "Hello")],
    ["changed from the calendar", () => writeProps(client, PATH, { due: "2026-10-03" }).catch((err: Error) => useWorkspace.getState().toast(err.message))],
    ["copied", async () => copyAsMarkdown((await vault.read(PATH)).meta)],
  ] as [string, () => Promise<unknown>][])("is not %s: a sentence names it, and the words stay on the page", async (_what, run) => {
    await openAndType();
    vi.spyOn(vault, "saveBody").mockRejectedValue(new Error("The disk is full"));
    const before = await textAt(PATH);
    await act(async () => void (await run()));
    expect(await paths()).toEqual(["library/atlas.md", PATH]);
    expect(await textAt(PATH)).toBe(before);
    expect(toasts().join("\n")).toContain("“Welcome” could not be saved");
    expect(screen.getByTestId("page-editor").textContent).toContain("Getting around town");
    // The disk is well again: the next save has the words.
    vi.mocked(vault.saveBody).mockRestore();
    await act(async () => void (await flushPath(PATH)));
    expect(await textAt(PATH)).toContain("Getting around town");
  });
});
