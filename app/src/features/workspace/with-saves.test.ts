import { expect, it, vi } from "vitest";

import type { NoteFile, VaultClient } from "../../lib/vault/types";
import { registerWriter } from "./page/open-page";
import { withSaves } from "./with-saves";

const note = (path: string) => ({ meta: { path }, text: "", hash: "h" }) as unknown as NoteFile;

it("a save asked for while its page is being moved goes to where the page went", async () => {
  let arrive: (answer: unknown) => void = () => {};
  const move = vi.fn(() => new Promise((done) => (arrive = done)));
  const saveBody = vi.fn(async () => ({ status: "saved" }));
  const client = withSaves({ move, saveBody } as unknown as VaultClient);

  const moved = client.move("library/plan.md", "trip");
  await vi.waitFor(() => expect(move).toHaveBeenCalled());
  const saved = client.saveBody("library/plan.md", "Words", "h");
  await new Promise((done) => setTimeout(done, 0));
  // Sent now, it would make the page again in the place it is leaving.
  expect(saveBody).not.toHaveBeenCalled();

  arrive({ ...note("projects/trip/plan.md"), moves: [], relinked: [] });
  await Promise.all([moved, saved]);
  expect(saveBody).toHaveBeenCalledExactlyOnceWith("projects/trip/plan.md", "Words", "h");
});

it("a page whose words cannot be saved is not moved, and another is", async () => {
  const move = vi.fn(async (path: string) => ({ ...note(path), moves: [], relinked: [] }));
  const client = withSaves({ move } as unknown as VaultClient);
  let unsaved = true;
  const forget = registerWriter({ file: () => ({ path: "library/plan.md", title: "Plan" }), flush: async () => {}, unsaved: () => unsaved });
  try {
    await expect(client.move("library/plan.md", "trip")).rejects.toThrow("“Plan” could not be saved");
    expect(move).not.toHaveBeenCalled();
    await client.move("library/atlas.md", "trip");
    expect(move).toHaveBeenCalledTimes(1);
  } finally {
    unsaved = false;
    forget();
  }
});

it("a deck is moved with its open words saved, and its last words go to where it went", async () => {
  const calls: string[] = [];
  const flush = vi.fn(async () => void calls.push("flush"));
  const at = new Set(["library/talk.deck"]);
  const client = withSaves({
    moveDeck: async (path: string) => {
      calls.push("move");
      at.delete(path);
      at.add("projects/trip/decks/talk.deck");
      return { path: "projects/trip/decks/talk.deck", moves: [[path, "projects/trip/decks/talk.deck"]], relinked: [], commit: "c" };
    },
    saveDeck: async (path: string) => {
      if (!at.has(path)) throw new Error(`No note at ${path}`);
      calls.push(path);
      return { status: "written" };
    },
  } as unknown as VaultClient);
  const forget = registerWriter({ file: () => ({ path: "library/talk.deck", title: "Talk" }), flush, unsaved: () => false });
  const moved = client.moveDeck("library/talk.deck", "trip");
  await vi.waitFor(() => expect(calls).toContain("move"));
  // One while it is being moved, and one from the editor as it closes.
  await client.saveDeck("library/talk.deck", "{}", "h");
  await moved;
  forget();
  await client.saveDeck("library/talk.deck", "{}", "h");
  expect(calls).toEqual(["flush", "move", "projects/trip/decks/talk.deck", "projects/trip/decks/talk.deck"]);
  await expect(client.saveDeck("library/other.deck", "{}", "h")).rejects.toThrow("No note at library/other.deck");
});
