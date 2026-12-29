import { describe, expect, it, vi } from "vitest";

import type { CommitInfo } from "../../lib/vault/types";
import { deckHistory, whoMade } from "./deck-history";

const commit = (over: Partial<CommitInfo>): CommitInfo => ({
  id: "c1",
  summary: "deck: save Talk",
  message: "deck: save Talk",
  author: "human",
  time: 1_700_000_000_000,
  agent: false,
  session: null,
  op: null,
  approvedBy: null,
  undoes: null,
  ...over,
});

describe("who made a version", () => {
  it("is you for a person's save and the assistant, by its session's name, for an agent's", () => {
    expect(whoMade({ agent: false, author: "human" })).toBe("You");
    expect(whoMade({ agent: true, author: "agent:kasten-chat" })).toBe("Assistant (kasten-chat)");
    expect(whoMade({ agent: true, author: "agent:" })).toBe("Assistant");
  });
});

describe("a deck's saved versions", () => {
  it("can be made at once of what the vault has gathered so far", async () => {
    const commitEdits = vi.fn(() => Promise.resolve("c9"));
    await deckHistory({ history: vi.fn(), version: vi.fn(), commitEdits }, "decks/talk.deck").keep?.();
    expect(commitEdits).toHaveBeenCalledOnce();
  });

  it("are the commits that changed the deck's file, newest first as the vault gives them, without the merges", async () => {
    const history = vi.fn(() => Promise.resolve([commit({ id: "c3", agent: true, author: "agent:chat" }), commit({ id: "c2", merge: true }), commit({ id: "c1", summary: "deck: create Talk" })]));
    const host = deckHistory({ history, version: vi.fn() }, "decks/talk.deck");
    expect(await host.versions()).toEqual([
      { id: "c3", time: 1_700_000_000_000, author: "Assistant (chat)", summary: "deck: save Talk", assistant: true },
      { id: "c1", time: 1_700_000_000_000, author: "You", summary: "deck: create Talk", what: "create" },
    ]);
    expect(history).toHaveBeenCalledWith("decks/talk.deck", 200);
  });

  it("tell an import, a restore and a name apart from an ordinary change, and carry the name", async () => {
    const history = vi.fn(() =>
      Promise.resolve([
        commit({ id: "n", summary: "version: Before the committee", label: "Before the committee" }),
        commit({ id: "r", summary: "restore: Talk to 2026-11-02 10:00" }),
        commit({ id: "i", summary: "deck: import Talk", agent: true, author: "agent:claude" }),
        commit({ id: "e", summary: "deck: edit Talk" }),
      ]),
    );
    const host = deckHistory({ history, version: vi.fn() }, "decks/talk.deck");
    const found = await host.versions();
    expect(found.map((v) => [v.id, v.what, v.label, v.assistant])).toEqual([
      ["n", "name", "Before the committee", undefined],
      ["r", "restore", undefined, undefined],
      ["i", "import", undefined, true],
      ["e", undefined, undefined, undefined],
    ]);
  });

  it("name the deck as it stands through the vault, for the path of this deck", async () => {
    const nameVersion = vi.fn(() => Promise.resolve("c9"));
    const host = deckHistory({ history: vi.fn(), version: vi.fn(), nameVersion }, "decks/talk.deck");
    await host.name?.("Sent to Anna");
    expect(nameVersion).toHaveBeenCalledWith("decks/talk.deck", "Sent to Anna");
  });

  it("do not offer to name a version in the browser preview, which keeps none", () => {
    const host = deckHistory({ history: vi.fn(), version: vi.fn(), kind: "preview", nameVersion: vi.fn() }, "decks/talk.deck");
    expect(host.name).toBeUndefined();
  });

  it("read the file as it was at a commit, and say so when the vault no longer has it", async () => {
    const version = vi.fn((rev: string) => Promise.resolve(rev === "c1" ? '{"format":"kasten-deck"}' : null));
    const host = deckHistory({ history: vi.fn(), version }, "decks/talk.deck");
    expect(await host.read("c1")).toBe('{"format":"kasten-deck"}');
    expect(version).toHaveBeenCalledWith("c1", "decks/talk.deck");
    expect(await host.read("gone")).toBeUndefined();
  });
});
