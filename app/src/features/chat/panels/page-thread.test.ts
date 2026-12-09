// The chat behind a page's AI panel: the page's own thread, found again after a restart, with the page as its
// context and each thread kept apart.

import { beforeEach, describe, expect, it } from "vitest";

import { useWorkspace } from "../../workspace/store";
import { useChat } from "../store";
import { CLAUDE, resetChat, scriptedChat, type Scripted } from "../test-kit";
import { addBlockContext, forgetPageThreads, newThreadOfPage, threadOfPage } from "./page-thread";

const NOTES = [
  { path: "library/plan.md", id: "n-plan", title: "Plan", kind: "page" },
  { path: "library/notes.md", id: "n-notes", title: "Notes", kind: "page" },
] as never[];
const PLAN = { key: "n-plan", path: "library/plan.md", id: "n-plan" };
const NOTE = { key: "n-notes", path: "library/notes.md", id: "n-notes" };

let chat: Scripted;
const store = () => useChat.getState();
const chipLabels = (id: string) => store().threads[id]!.context.map((c) => c.label);

beforeEach(async () => {
  localStorage.clear();
  forgetPageThreads();
  chat = scriptedChat([CLAUDE]);
  resetChat(chat);
  await store().loadProviders();
  useWorkspace.setState({ notes: NOTES });
});

/** A chat of an earlier run that is tied to the page. */
function saved(id: string, path: string, noteId: string, messages = 1) {
  const bound = { kind: "page" as const, path, id: noteId };
  chat.threadList = [...chat.threadList, { id, title: "Earlier", updated: 1, status: "idle", provider: "Claude", model: "m", bound }];
  chat.ties[id] = bound;
  chat.loads[id] = {
    ui: { v: 1, messages: Array.from({ length: messages }, (_, i) => ({ id: `m${i}`, role: "user", text: `Question ${i}`, context: [] })), context: [{ kind: "note", label: "Plan", ref: [path] }] },
    status: "idle",
    seq: 1,
    plan: [],
    title: "Earlier",
    provider: "Claude",
    model: "m",
    queued: [],
  };
}

describe("a page with no chat yet", () => {
  it("gets a new thread with the page as its context, which does not follow the page in front", async () => {
    const id = await threadOfPage(PLAN);
    expect(typeof id).toBe("string");
    const thread = store().threads[id as string]!;
    expect(chipLabels(id as string)).toEqual(["Plan"]);
    expect(thread.context[0]).toMatchObject({ kind: "note", ref: ["library/plan.md"] });
    expect(thread.follow).toBe(false);
    // It is the panel's, not the dock's.
    expect(store().active).toBeNull();
  });

  it("is tied to the page with its first message, not before (an empty chat is not saved)", async () => {
    const id = (await threadOfPage(PLAN)) as string;
    expect(chat.ties).toEqual({});
    await store().send(id, "Tighten this page");
    await expect.poll(() => chat.ties[id]).toEqual({ kind: "page", path: "library/plan.md", id: "n-plan" });
    expect(chat.requests[0]!.context).toEqual([{ kind: "note", label: "Plan", ref: ["library/plan.md"] }]);
  });

  it("is the same thread when asked again while this window has it", async () => {
    const id = await threadOfPage(PLAN);
    expect(await threadOfPage(PLAN)).toBe(id);
    expect(store().order).toHaveLength(1);
  });

  it("keeps each page's thread apart", async () => {
    const a = await threadOfPage(PLAN);
    const b = await threadOfPage(NOTE);
    expect(a).not.toBe(b);
    expect(chipLabels(b as string)).toEqual(["Notes"]);
    expect(chipLabels(a as string)).toEqual(["Plan"]);
  });
});

describe("a page that was talked about in an earlier run", () => {
  it("brings that chat back, with its messages, and does not make another", async () => {
    saved("plan-chat", "library/plan.md", "n-plan");
    expect(await threadOfPage(PLAN)).toBe("plan-chat");
    expect(store().threads["plan-chat"]!.messages).toHaveLength(1);
    expect(store().order).toEqual(["plan-chat"]);
    // It is not shown in the dock by this.
    expect(store().active).toBeNull();
  });

  it("is told, not given an empty chat, when the saved one cannot be read", async () => {
    saved("plan-chat", "library/plan.md", "n-plan");
    chat.loadErrors["plan-chat"] = { kind: "adoptFailed", reason: "damaged", message: "Damaged." };
    expect(await threadOfPage(PLAN)).toEqual({ failed: "plan-chat" });
    expect(store().order).toEqual([]);
  });

  it("puts the page back as context only in a chat with nothing said yet", async () => {
    saved("plan-chat", "library/plan.md", "n-plan");
    chat.loads["plan-chat"]!.ui = { v: 1, messages: [{ id: "m0", role: "user", text: "Hi", context: [] }], context: [] };
    const id = (await threadOfPage(PLAN)) as string;
    // The person took the chip out of a chat with history: it stays out.
    expect(chipLabels(id)).toEqual([]);
  });
});

describe("a new chat in the panel", () => {
  it("leaves the old one in the list and moves the tie to the new one", async () => {
    saved("plan-chat", "library/plan.md", "n-plan");
    const old = (await threadOfPage(PLAN)) as string;
    const next = await newThreadOfPage(PLAN, old);
    expect(next).not.toBe(old);
    expect(chat.newThreads).toEqual([old]);
    expect(chipLabels(next)).toEqual(["Plan"]);
    expect(store().threads[next]!.follow).toBe(false);
    // The panel now holds the new one.
    expect(await threadOfPage(PLAN)).toBe(next);
    expect(store().threads[old]).toBeTruthy();
  });
});

describe("a block asked about", () => {
  it("is kept with the thread as a selection of the page, under its heading", async () => {
    const id = (await threadOfPage(PLAN)) as string;
    expect(addBlockContext(id, PLAN, { text: "The launch is in May.", heading: "Dates" })).toBe(true);
    const chip = store().threads[id]!.context.find((c) => c.kind === "selection")!;
    expect(chip.label).toBe("Selection · “The launch is in May.” · Plan");
    expect(chip.selection).toEqual({ source: { kind: "page", path: "library/plan.md" }, text: "The launch is in May.", heading: "Dates", pinned: true });
    await store().send(id, "Say this better");
    expect(chat.requests[0]!.context.map((c) => c.kind)).toEqual(["note", "selection"]);
  });

  it("adds the same block once, and says no when the thread holds five already", async () => {
    const id = (await threadOfPage(PLAN)) as string;
    addBlockContext(id, PLAN, { text: "One block" });
    addBlockContext(id, PLAN, { text: "One block" });
    expect(store().threads[id]!.context.filter((c) => c.kind === "selection")).toHaveLength(1);
    for (const n of [2, 3, 4, 5]) expect(addBlockContext(id, PLAN, { text: `Block ${n}` })).toBe(true);
    expect(addBlockContext(id, PLAN, { text: "Block six" })).toBe(false);
  });
});
