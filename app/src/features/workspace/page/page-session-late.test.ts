// Words typed as the page starts again on what its file says now: the editor
// that is going has them for a moment longer, and they go to the one that comes.

import { expect, it, vi } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { PageSession, type SessionEvents } from "./page-session";

const PATH = "library/notes.md";
const HEAD = "---\nid: 01K5Y2WE1C0MEPAGE000000001\ntitle: Notes\n---\n";

async function setup(body: string) {
  const vault = new MemoryVault({ [PATH]: `${HEAD}${body}` });
  const events = { onState: vi.fn(), onNote: vi.fn(), onRenamed: vi.fn(), onConflict: vi.fn(), onMerged: vi.fn(), onError: vi.fn(), onRecovered: vi.fn(), onLate: vi.fn() } satisfies SessionEvents;
  const open = async () => new PageSession(vault, PATH, await vault.read(PATH), events, 10_000);
  /** Another program writes the page. */
  const outside = async (text: string) => vault.saveBody(PATH, text, (await vault.read(PATH)).hash);
  return { vault, events, open, outside };
}

it("words that wait are handed to the page that starts again, joined with what the file says now", async () => {
  const { vault, open, outside } = await setup("One\n\nTwo\n\nThree\n");
  const session = await open();
  session.editBody("One\n\nTwo\n\nThree, typed\n");
  await outside("One, from elsewhere\n\nTwo\n\nThree\n");
  expect(session.handOver(await vault.read(PATH))).toBe("One, from elsewhere\n\nTwo\n\nThree, typed\n");
  // They are the other page's to save now: written here as well, they would be there twice.
  await session.close();
  expect((await vault.read(PATH)).text).not.toContain("typed");
});

it("words on a line that changed elsewhere too stay, and are kept in a copy beside the page", async () => {
  const { vault, events, open, outside } = await setup("One\n");
  const session = await open();
  session.editBody("One, typed\n");
  await outside("One, from elsewhere\n");
  expect(session.handOver(await vault.read(PATH))).toBeNull();
  await session.close();
  expect((await vault.read(PATH)).text).toContain("One, from elsewhere");
  const copy = events.onConflict.mock.calls[0]?.[0] as string;
  expect((await vault.read(copy)).text).toContain("One, typed");
});

it("a key pressed after the page was left for the new one is handed on, and joined with what that one shows", async () => {
  const { events, open, outside } = await setup("One\n\nTwo\n\nThree\n");
  const old = await open();
  await outside("One, from elsewhere\n\nTwo\n\nThree\n");
  const next = await open();
  await old.close();
  old.editBody("One\n\nTwo\n\nThree!\n");
  expect(events.onLate).toHaveBeenCalledExactlyOnceWith("One\n\nTwo\n\nThree\n", "One\n\nTwo\n\nThree!\n");
  expect(next.join("One\n\nTwo\n\nThree\n", "One\n\nTwo\n\nThree!\n")).toBe("One, from elsewhere\n\nTwo\n\nThree!\n");
  // The same line in both: neither is written over the other.
  expect(next.join("One\n\nTwo\n\nThree\n", "One!\n\nTwo\n\nThree\n")).toBeNull();
});
