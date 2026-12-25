// The pages an answer names against the notes there are and the pages the chat
// opened: what is missing, what was not opened, and when nothing is said.

import { describe, expect, it } from "vitest";

import type { NoteMeta } from "../../lib/vault/types";
import { checkSources, linksIn, sourcesLine, type Source } from "./sources";
import type { Answer, Message, Part, UserMessage } from "./thread";
import type { ContextChip } from "./types";

const note = (path: string, title: string): NoteMeta => ({ path, title, tags: [], aliases: [], props: {} }) as unknown as NoteMeta;
const notes = [note("library/trip.md", "Trip plans"), note("library/budget.md", "Budget"), note("projects/a/pages/ideas.md", "Ideas")];

const tool = (name: string, paths: string[], over: { summary?: string; input?: unknown; ok?: boolean; staged?: boolean } = {}): Part => ({
  kind: "tool",
  call: { id: name, name, input: over.input ?? {} },
  result: { id: name, ok: over.ok ?? true, summary: over.summary ?? "Done", paths, ...(over.staged ? { staged: true } : {}) },
});
const answer = (text: string, parts: Part[] = [], over: Partial<Answer> = {}): Answer => ({ id: "a1", role: "assistant", turn: "t1", provider: "Claude", model: "m", parts: [...parts, { kind: "text", text }], status: "done", error: null, pinned: null, ...over }) as Answer;
const question = (context: Partial<ContextChip>[] = []): UserMessage => ({ id: "q", role: "user", text: "?", context: context as UserMessage["context"] });

const states = (one: Answer, before: Message[] = [question()]) => Object.fromEntries(checkSources(one, { messages: [...before, one], notes }).map((s: Source) => [s.target, s.state]));

describe("the links of an answer", () => {
  it("are found in lists, tables and quotes, and not in code", () => {
    expect(linksIn("See [[Budget|money]].\n\n- [[Ideas]]\n\n> **[[Trip plans]]**\n\n`[[Not this]]`\n\n```\n[[Nor this]]\n```").map((l) => l.title)).toEqual(["Budget", "Ideas", "Trip plans"]);
  });
});

describe("checking them", () => {
  it("tells pages that were opened, not opened, and not there", () => {
    const one = answer("[[Trip plans]], [[Budget]], [[Budget|again]] and [[Nowhere]]", [tool("read_note", ["library/trip.md"])]);
    expect(states(one)).toEqual({ "Trip plans": "ok", Budget: "unread", Nowhere: "missing" });
  });

  it("counts the question's context, earlier answers and a path as the page", () => {
    const before = [question([{ kind: "note", label: "Trip plans", ref: ["library/trip.md"] }]), answer("Read.", [tool("read_note", ["library/budget.md"])], { id: "a0" }), question()];
    expect(states(answer("[[library/trip]] and [[Budget]]"), before)).toEqual({ "library/trip": "ok", Budget: "ok" });
  });

  it("counts what the answer made as there and opened, also while it waits", () => {
    const one = answer("Made [[Packing list]] and [[Menu]]", [
      tool("create_note", ["library/packing-list.md"], { staged: true, input: { title: "Packing list" } }),
      tool("create_note", [], { summary: "Created “Menu”, waiting for review", input: { title: "Menu" } }),
    ]);
    expect(states(one)).toEqual({ "Packing list": "ok", Menu: "ok" });
  });

  it("does not say a page was not opened when a search may have shown its text", () => {
    expect(states(answer("[[Budget]] and [[Nowhere]]", [tool("search", [])]))).toEqual({ Budget: "ok", Nowhere: "missing" });
    expect(states(answer("[[Budget]]"), [question([{ kind: "tag", label: "#money", ref: ["money"] }])])).toEqual({ Budget: "ok" });
    // A list of tags, and a search that failed, showed no page.
    expect(states(answer("[[Budget]]", [tool("list_tags", []), tool("search", [], { ok: false })]))).toEqual({ Budget: "unread" });
  });

  it("says only what is missing for a coding agent", () => {
    expect(states(answer("[[Budget]] and [[Nowhere]]", [], { provider: "Claude Code (CLI)" }))).toEqual({ Budget: "ok", Nowhere: "missing" });
  });

  it("leaves days and other files alone, and is silent while streaming or before the notes are there", () => {
    expect(states(answer("[[2026-03-01]] and [[talk.deck]]"))).toEqual({ "2026-03-01": "ok", "talk.deck": "ok" });
    expect(states(answer("[[Nowhere]]", [], { status: "streaming" }))).toEqual({});
    expect(checkSources(answer("[[Nowhere]]"), { messages: [], notes: [] })).toEqual([]);
  });
});

describe("the line", () => {
  const some = (...all: Source["state"][]) => all.map((state, i) => ({ target: `${i}`, label: `${i}`, state }));
  it("says what does not match, and nothing when all does", () => {
    expect(sourcesLine(some("ok"))).toBeNull();
    expect(sourcesLine(some("missing"))).toBe("1 page is not in your notes");
    expect(sourcesLine(some("unread", "unread"))).toBe("2 pages were not opened for this answer");
    expect(sourcesLine(some("missing", "missing", "unread"))).toBe("2 pages are not in your notes · 1 page was not opened for this answer");
  });
});
