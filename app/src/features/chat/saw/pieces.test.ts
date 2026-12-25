import { describe, expect, it } from "vitest";

import { restore, savedOf } from "../saved-thread";
import { newThread, type Answer, type Message, type Part, type Thread, type UserMessage } from "../thread";
import { applyEvent, sentAlong, startTurn } from "../thread-turn";
import type { ContextChip } from "../types";
import { whatTheAiSaw } from "./pieces";

const page = (path: string, label = path): ContextChip => ({ kind: "note", label, ref: [path] });
const asked = (context: ContextChip[], more: Partial<UserMessage> = {}): UserMessage => ({ id: "q", role: "user", text: "Why?", context, ...more });
const answer = (more: Partial<Answer> = {}): Answer => ({ id: "a", role: "assistant", turn: "t", provider: "Claude", model: "small", parts: [], status: "done", error: null, pinned: null, startedAt: 1_000, ...more });
const tool = (name: string, result: Partial<NonNullable<Extract<Part, { kind: "tool" }>["result"]>>): Part => ({ kind: "tool", call: { id: name, name, input: null }, result: { id: name, ok: true, summary: "", paths: [], ...result } });
const saw = (messages: Message[], forks?: Thread["forks"]) => whatTheAiSaw({ messages, forks });

describe("what the AI saw in a chat", () => {
  it("lists what was attached and what the tools read, newest first, with the service and when", () => {
    const pieces = saw([asked([page("a.md", "A")]), answer(), asked([]), answer({ provider: "Local", startedAt: 2_000, parts: [tool("read_note", { summary: "Read “B”", paths: ["b.md"], seen: ["b.md"] })] })]);
    expect(pieces.map((p) => [p.path, p.kind, p.service, p.at])).toEqual([
      ["b.md", "read", "Local", 2_000],
      ["a.md", "note", "Claude", 1_000],
    ]);
  });

  it("says once what went more than once, with its newest time", () => {
    const pieces = saw([asked([page("a.md")]), answer(), asked([page("a.md")]), answer({ startedAt: 5_000 })]);
    expect(pieces).toHaveLength(1);
    expect(pieces[0]).toMatchObject({ times: 2, at: 5_000 });
  });

  it("leaves out what was hidden and so not sent, also one card of several", () => {
    const cards: ContextChip = { kind: "cards", label: "2 cards", ref: ["c1.md", "c2.md"] };
    expect(saw([asked([page("a.md"), cards]), answer({ withheld: ["a.md", "c2.md"] })]).map((p) => p.path)).toEqual(["c1.md"]);
  });

  it("names the passage, the PDF pages and the files that went", () => {
    const passage: ContextChip = { kind: "selection", label: "A", ref: [], selection: { source: { kind: "page", path: "a.md" }, text: "Two\nlines", pinned: true } };
    const pdf: ContextChip = { kind: "pdf", label: "Primer", ref: ["sources/primer.pdf", "pages:3-5"] };
    const pieces = saw([asked([passage, pdf], { attachments: [{ id: "1", name: "notes.txt", kind: "text", label: "notes.txt" }] }), answer()]);
    expect(pieces.map((p) => [p.path, p.label, p.detail])).toEqual([
      [null, "notes.txt", "An attached file"],
      ["sources/primer.pdf", "Primer", "Pages 3-5"],
      ["a.md", "A", "Selected text: Two lines"],
    ]);
  });

  it("does not list a change, a read that failed, or an answer the app refused before it was sent", () => {
    expect(saw([asked([]), answer({ parts: [tool("append", { paths: ["a.md"] }), tool("read_note", { ok: false, paths: ["b.md"] })] })])).toEqual([]);
    expect(saw([asked([page("a.md")]), answer({ turn: null, status: "error" })])).toEqual([]);
  });

  it("reads a chat kept before results said what they told", () => {
    const pieces = saw([asked([]), answer({ startedAt: undefined, parts: [tool("search", { summary: "Searched for “x”: 3 notes" }), tool("read_note", { summary: "Read “B”", paths: ["b.md"] })] })]);
    expect(pieces.map((p) => [p.path, p.label, p.at])).toEqual([
      ["b.md", "", null],
      [null, "Searched for “x”: 3 notes", null],
    ]);
  });

  it("counts the other versions of a conversation, which were sent too", () => {
    const pieces = saw([asked([]), answer()], [{ at: 0, shown: 1, live: 1, versions: [{ messages: [asked([page("old.md")]), answer()], forks: [] }, null] }]);
    expect(pieces.map((p) => p.path)).toEqual(["old.md"]);
  });

  it("keeps what it needs with the chat: what stayed here, what tools told, what went on the way", () => {
    let thread = startTurn({ ...newThread({ id: "t1" }), context: [page("a.md"), page("secret.md")] }, "Why?", "Claude", "small", [], ["quoted.md"]);
    thread = sentAlong(thread, { context: [page("later.md")] });
    const event = { chat: "t1", turn: "t" };
    thread = applyEvent(thread, { ...event, kind: "notice", code: "hidden", text: "“secret” is hidden from AI, so it was not sent.", withheld: ["secret.md"] });
    thread = applyEvent(thread, { ...event, kind: "tool", tool: { id: "1", name: "search", input: {} } });
    thread = applyEvent(thread, { ...event, kind: "toolResult", result: { id: "1", ok: true, summary: "Searched", paths: [], seen: ["found.md"] } });
    const back = restore("t1", { ui: JSON.parse(JSON.stringify(savedOf(thread))), status: "idle", seq: 0, plan: [], title: "", provider: "Claude", model: "small", queued: [] });
    const paths = (from: Pick<Thread, "messages" | "forks">) => whatTheAiSaw(from).map((p) => p.path);
    expect(paths(thread)).toEqual(["found.md", "later.md", "quoted.md", "a.md"]);
    expect(paths(back)).toEqual(paths(thread));
  });
});
