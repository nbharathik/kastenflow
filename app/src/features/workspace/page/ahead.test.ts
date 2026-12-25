import { beforeEach, expect, it, vi } from "vitest";

import type { NoteFile, NoteMeta, VaultClient, VaultEvents } from "../../../lib/vault/types";
import { newDraft } from "../drafts";
import { startLive } from "../status";
import { useWorkspace } from "../store";
import { withSaves } from "../with-saves";
import { forgetAhead, MOST_CHARS, MOST_KEPT, onAhead, readAhead, takeAhead } from "./ahead";
import { registerWriter } from "./open-page";

const A = "library/plan.md";
const B = "library/atlas.md";

const note = (path: string, text = `---\ntitle: Plan\n---\nWords of ${path}\n`, modified = 1) => ({ meta: { path, modified }, text, hash: text }) as unknown as NoteFile;

/** A vault that answers each read at once, and the calls a test adds. */
function vault(more: object = {}) {
  const read = vi.fn(async (path: string) => note(path));
  return { read, client: withSaves({ read, ...more } as unknown as VaultClient) };
}

beforeEach(() => {
  forgetAhead();
  onAhead(() => {});
  useWorkspace.setState({ notes: [] });
});

it("keeps a page that was read, and has its text sorted out", async () => {
  const sorted = vi.fn();
  onAhead(sorted);
  const { client, read } = vault();
  await Promise.all([readAhead(client, A), readAhead(client, A)]);
  expect(takeAhead(client, A)?.text).toContain("Words of");
  // Taking it leaves it there, and it is not read twice.
  expect(takeAhead(client, A)).not.toBeNull();
  await readAhead(client, A);
  expect(read).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => expect(sorted).toHaveBeenCalledExactlyOnceWith(`Words of ${A}\n`));
});

it("leaves drafts and files that are no page alone, and says nothing about a page that cannot be read", async () => {
  const { client, read } = vault();
  for (const path of [newDraft({ kind: "page", title: "" }), "boards/map.canvas", "decks/talk.deck", "#book"]) await readAhead(client, path);
  expect(read).not.toHaveBeenCalled();
  read.mockRejectedValueOnce(new Error("gone"));
  await expect(readAhead(client, A)).resolves.toBeUndefined();
  expect(takeAhead(client, A)).toBeNull();
  // It may be tried again.
  await readAhead(client, A);
  expect(takeAhead(client, A)).not.toBeNull();
});

it("drops a page whose file changed on disk, also while it is being read", async () => {
  let events!: VaultEvents;
  const none = async () => [];
  const { client, read } = vault({
    list: none, boards: none, decks: none, diagrams: none, notesAt: none, status: () => new Promise(() => {}), revision: () => new Promise(() => {}),
    watch: (heard: VaultEvents) => ((events = heard), () => {}),
  });
  const stop = startLive(client);
  try {
    await Promise.all([readAhead(client, A), readAhead(client, B)]);
    events.changed([A]);
    expect(takeAhead(client, A)).toBeNull();
    expect(takeAhead(client, B)).not.toBeNull();

    let answer!: (found: NoteFile) => void;
    read.mockImplementationOnce(() => new Promise((done) => (answer = done)));
    const under = readAhead(client, A);
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(3));
    events.changed([A]);
    answer(note(A, "old"));
    await under;
    expect(takeAhead(client, A)).toBeNull();

    events.changed(["library"]);
    expect(takeAhead(client, B)).toBeNull();
    await readAhead(client, B);
    events.rescanned!();
    expect(takeAhead(client, B)).toBeNull();
  } finally {
    stop();
  }
});

it("drops the page a save writes, and all of them for a change that may reach more", async () => {
  let land!: () => void;
  const saveBody = vi.fn((path: string) => new Promise((done) => (land = () => done({ status: "written", note: note(path) }))));
  const { client } = vault({ saveBody, rename: async (path: string) => ({ note: note(path), relinked: [] }) });
  await Promise.all([readAhead(client, A), readAhead(client, B)]);
  const saved = client.saveBody(A, "New", "h");
  await vi.waitFor(() => expect(saveBody).toHaveBeenCalled());
  expect(takeAhead(client, A)).toBeNull();
  // Read while the save was on its way: it may be the text from before.
  await readAhead(client, A);
  land();
  await saved;
  expect(takeAhead(client, A)).toBeNull();
  expect(takeAhead(client, B)).not.toBeNull();
  await client.rename(A, "Trip");
  expect(takeAhead(client, B)).toBeNull();
});

it("does not hand out a page that the list knows newer, or that has words waiting", async () => {
  const { client } = vault();
  await readAhead(client, A);
  let waiting = true;
  const forget = registerWriter({ file: () => ({ path: A, title: "Plan" }), flush: async () => {}, unsaved: () => waiting });
  expect(takeAhead(client, A)).toBeNull();
  waiting = false;
  forget();
  expect(takeAhead(client, A)).not.toBeNull();
  useWorkspace.setState({ notes: [{ path: A, title: "Plan", kind: "page", modified: 2 } as NoteMeta] });
  expect(takeAhead(client, A)).toBeNull();
});

it("keeps nothing of another vault, nor after the window was away", async () => {
  const one = vault();
  const other = vault();
  await readAhead(one.client, A);
  expect(takeAhead(other.client, A)).toBeNull();
  expect(takeAhead(one.client, A)).toBeNull();
  await readAhead(one.client, A);
  window.dispatchEvent(new Event("focus"));
  expect(takeAhead(one.client, A)).toBeNull();
});

it("throws a read of the vault before away when it answers late", async () => {
  const one = vault();
  const other = vault();
  let answer!: (found: NoteFile) => void;
  one.read.mockImplementationOnce(() => new Promise((done) => (answer = done)));
  const late = readAhead(one.client, A);
  await vi.waitFor(() => expect(one.read).toHaveBeenCalled());
  await readAhead(other.client, B);
  answer(note(A));
  await late;
  expect(takeAhead(other.client, A)).toBeNull();
  expect(takeAhead(other.client, B)).not.toBeNull();
});

it("reads three at a time and keeps a bounded number of pages and characters", async () => {
  const { client, read } = vault();
  let now = 0;
  let most = 0;
  read.mockImplementation(async (path) => {
    most = Math.max(most, ++now);
    await new Promise((done) => setTimeout(done, 1));
    now--;
    return note(path);
  });
  const paths = Array.from({ length: MOST_KEPT + 5 }, (_, i) => `library/${i}.md`);
  await Promise.all(paths.map((path) => readAhead(client, path)));
  expect(most).toBe(3);
  expect(paths.filter((path) => takeAhead(client, path))).toEqual(paths.slice(5));

  const long = "x".repeat(MOST_CHARS / 2);
  read.mockImplementation(async (path) => note(path, long));
  for (const path of [A, B, "library/third.md"]) await readAhead(client, path);
  expect(takeAhead(client, A)).toBeNull();
  expect(takeAhead(client, B)).not.toBeNull();
  read.mockImplementation(async (path) => note(path, long + long + "x"));
  await readAhead(client, A);
  expect(takeAhead(client, A)).toBeNull();
  expect(takeAhead(client, B)).not.toBeNull();
});
