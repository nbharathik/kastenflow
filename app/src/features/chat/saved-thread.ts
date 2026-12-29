// A thread as it is kept between runs. The window's own copy of a thread (its
// messages, chips, name, settings, plan, how far it has taken in the backend's
// events) is what `chat_save_ui` stores and `chat_load` gives back; the backend
// has the conversation itself. This is the pure part: the copy, how it is read
// back without trust, and how a thread that was working or stopped short is
// brought back. How much of it fits is in saved-size.ts, when it is written in
// persister.ts.

import type { LoadedThread, Paused, PlanItem, RunStatus } from "./agent-types";
import { readSettings } from "./settings";
import { newId, newThread, type Answer, type AnswerStatus, type Chip, type Message, type OfflineMessage, type Part, type SentAlong, type SentAttachment, type Thread } from "./thread";
import { pauseDetail, planOf, usedOf } from "./thread-events";
import { readForks, type Branch, type Fork } from "./thread-versions";
import type { ChipKind, ContextChip, FailKind, SelectionPayload, SelectionSource } from "./types";

const VERSION = 1;

/** The window's copy of a thread, as it is stored. */
export interface SavedThread {
  v: typeof VERSION;
  id: string;
  created: number;
  provider: string | null;
  model: string | null;
  title?: string;
  follow?: boolean;
  direct?: boolean;
  auto?: boolean;
  look?: boolean;
  used?: Thread["used"];
  allowImages?: boolean;
  settings?: Thread["settings"];
  context: Chip[];
  messages: Message[];
  session: string | null;
  changed: boolean;
  undone: boolean;
  changes?: Thread["changes"];
  plan?: PlanItem[];
  queued?: string[];
  /** Messages written while offline (at most `OFFLINE_KEPT`). */
  offline?: OfflineMessage[];
  pause?: Paused;
  /** Earlier versions of the conversation (thread-versions.ts). */
  forks?: Fork[];
  /** The highest event number taken in: `chat_load` gives it back, so only the events after it are replayed. */
  seq?: number;
}

const clean = (message: Message): Message => {
  if (message.role === "assistant") {
    const { retry: _retry, ...rest } = message;
    return rest;
  }
  if (!message.attachments) return message;
  // A picture's small copy is an address that lives only as long as this window.
  return { ...message, attachments: message.attachments.map(({ thumb: _thumb, ...rest }) => rest) };
};

/** The most messages written offline that are kept with a thread. */
export const OFFLINE_KEPT = 20;

const cleanOffline = (one: OfflineMessage): OfflineMessage => (one.attachments ? { ...one, attachments: one.attachments.map(({ thumb: _thumb, ...rest }) => rest) } : one);

const cleanBranch = (branch: Branch): Branch => ({ messages: branch.messages.map(clean), forks: branch.forks.map(cleanFork) });
const cleanFork = (fork: Fork): Fork => ({ ...fork, versions: fork.versions.map((v) => (v ? cleanBranch(v) : v)) });

/** What of `thread` is kept: everything but what is only of this moment (it works, it is stopping, the step it is on). */
export function savedOf(thread: Thread): SavedThread {
  return {
    v: VERSION,
    id: thread.id,
    created: thread.created,
    provider: thread.provider,
    model: thread.model,
    ...(thread.title !== undefined ? { title: thread.title } : {}),
    ...(thread.follow !== undefined ? { follow: thread.follow } : {}),
    ...(thread.direct !== undefined ? { direct: thread.direct } : {}),
    ...(thread.auto !== undefined ? { auto: thread.auto } : {}),
    ...(thread.look !== undefined ? { look: thread.look } : {}),
    ...(thread.used ? { used: thread.used } : {}),
    ...(thread.allowImages !== undefined ? { allowImages: thread.allowImages } : {}),
    ...(thread.settings ? { settings: thread.settings } : {}),
    context: thread.context,
    messages: thread.messages.map(clean),
    session: thread.session,
    changed: thread.changed,
    undone: thread.undone,
    ...(thread.changes ? { changes: thread.changes } : {}),
    ...(thread.plan ? { plan: thread.plan } : {}),
    ...(thread.queued ? { queued: thread.queued } : {}),
    ...(thread.offline?.length ? { offline: thread.offline.slice(0, OFFLINE_KEPT).map(cleanOffline) } : {}),
    ...(thread.pause ? { pause: thread.pause } : {}),
    ...(thread.forks?.length ? { forks: thread.forks.map(cleanFork) } : {}),
    ...(thread.seq !== undefined ? { seq: thread.seq } : {}),
  };
}

// Reading a blob back: anything may be there, so every field is checked.

const object = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const CHIP_KINDS: ReadonlySet<string> = new Set<ChipKind>(["note", "board", "cards", "tag", "search", "deck", "slide", "diagram", "latex", "pdf", "attachment", "selection"]);
const SOURCES: ReadonlySet<string> = new Set(["page", "pdf", "latex", "slide"]);

/** A selection as saved: checked field by field, none when it does not hold together. */
function readSelection(raw: unknown): SelectionPayload | undefined {
  const { source, text: words, heading, range, pinned } = object(raw);
  const { kind, path, id } = object(source);
  if (typeof kind !== "string" || !SOURCES.has(kind) || typeof path !== "string" || typeof words !== "string") return undefined;
  const { from, to } = object(range);
  return {
    source: { kind: kind as SelectionSource["kind"], path, ...(typeof id === "string" ? { id } : {}) },
    text: words,
    ...(typeof heading === "string" ? { heading } : {}),
    ...(typeof from === "number" && typeof to === "number" ? { range: { from, to } } : {}),
    pinned: pinned === true,
  };
}
const STATUSES: ReadonlySet<string> = new Set<AnswerStatus>(["streaming", "done", "stopped", "error", "paused"]);
const FAILS: ReadonlySet<string> = new Set<FailKind>(["cancelled", "connection", "offline", "notRunning", "credit", "modelUnavailable", "permission", "rateLimited", "tooLong", "refused", "other"]);

function readChips(raw: unknown): Chip[] {
  return list(raw).flatMap((item): Chip[] => {
    const { kind, label, ref, origin, selection } = object(item);
    if (typeof kind !== "string" || !CHIP_KINDS.has(kind) || typeof label !== "string" || !Array.isArray(ref)) return [];
    const picked = kind === "selection" ? readSelection(selection) : undefined;
    // A selection without its text is nothing to send.
    if (kind === "selection" && !picked) return [];
    return [{ kind: kind as ChipKind, label, ref: ref.filter((r): r is string => typeof r === "string"), ...(picked ? { selection: picked } : {}), ...(origin === "auto" || origin === "pinned" || origin === "added" ? { origin } : {}) }];
  });
}

const readContext = (raw: unknown): ContextChip[] => readChips(raw).map(({ kind, label, ref, selection }) => ({ kind, label, ref, ...(selection ? { selection } : {}) }));

function readAttachments(raw: unknown): SentAttachment[] {
  return list(raw).flatMap((item): SentAttachment[] => {
    const { id, name, kind, label } = object(item);
    return typeof id === "string" && typeof name === "string" && (kind === "text" || kind === "image") ? [{ id, name, kind, label: typeof label === "string" ? label : name }] : [];
  });
}

function readParts(raw: unknown): Part[] {
  return list(raw).flatMap((item): Part[] => {
    const part = object(item);
    if (part["kind"] === "text" && typeof part["text"] === "string") return [{ kind: "text", text: part["text"] }];
    if (part["kind"] === "steer" && typeof part["text"] === "string") return [{ kind: "steer", text: part["text"] }];
    if (part["kind"] === "approval") {
      const ask = object(part["ask"]);
      const state = ask["state"];
      if (typeof ask["id"] !== "string" || typeof ask["question"] !== "string" || (state !== "asking" && state !== "allowed" && state !== "denied" && state !== "over")) return [];
      return [{ kind: "approval", ask: { id: ask["id"], agent: text(ask["agent"]) ?? "", tool: text(ask["tool"]) ?? "", question: ask["question"], detail: text(ask["detail"]) ?? "", state } }];
    }
    if (part["kind"] === "tool") {
      const call = object(part["call"]);
      if (typeof call["id"] !== "string" || typeof call["name"] !== "string") return [];
      const result = object(part["result"]);
      const done = typeof result["id"] === "string" ? { id: result["id"], ok: result["ok"] === true, summary: text(result["summary"]) ?? "", paths: list(result["paths"]).filter((p): p is string => typeof p === "string"), ...(result["staged"] === true ? { staged: true } : {}), ...(Array.isArray(result["seen"]) ? { seen: strings(result["seen"]) } : {}) } : null;
      return [{ kind: "tool", call: { id: call["id"], name: call["name"], input: call["input"] ?? null }, result: done }];
    }
    return [];
  });
}

const strings = (raw: unknown): string[] => list(raw).filter((one): one is string => typeof one === "string");

const readFrom = (raw: unknown): { from?: string[] } => {
  const from = strings(raw);
  return from.length ? { from } : {};
};

function readAlong(raw: unknown): SentAlong {
  const { context, attachments, from } = object(raw);
  const files = readAttachments(attachments);
  return { context: readContext(context), ...(files.length ? { attachments: files } : {}), ...readFrom(from) };
}

function readMessage(raw: unknown): Message | null {
  const m = object(raw);
  const id = text(m["id"]) ?? newId("m");
  if (m["role"] === "user") {
    if (typeof m["text"] !== "string") return null;
    const attachments = readAttachments(m["attachments"]);
    return { id, role: "user", text: m["text"], context: readContext(m["context"]), ...(attachments.length ? { attachments } : {}), ...readFrom(m["from"]) };
  }
  if (m["role"] === "assistant") {
    const status = typeof m["status"] === "string" && STATUSES.has(m["status"]) ? (m["status"] as AnswerStatus) : "done";
    const kind = typeof m["errorKind"] === "string" && FAILS.has(m["errorKind"]) ? (m["errorKind"] as FailKind) : undefined;
    const answer: Answer = {
      id,
      role: "assistant",
      turn: text(m["turn"]) ?? null,
      provider: text(m["provider"]) ?? "",
      model: text(m["model"]) ?? "",
      parts: readParts(m["parts"]),
      status,
      error: text(m["error"]) ?? null,
      pinned: text(m["pinned"]) ?? null,
      ...(kind ? { errorKind: kind } : {}),
      ...(text(m["errorDetail"]) ? { errorDetail: text(m["errorDetail"])! } : {}),
      ...(m["byDefault"] === true ? { byDefault: true } : {}),
      ...(text(m["notice"]) ? { notice: text(m["notice"])! } : {}),
      ...(strings(m["withheld"]).length ? { withheld: strings(m["withheld"]) } : {}),
      ...(list(m["along"]).length ? { along: list(m["along"]).map(readAlong) } : {}),
      ...(typeof m["startedAt"] === "number" ? { startedAt: m["startedAt"] } : {}),
    };
    return answer;
  }
  return null;
}

const REASONS = ["rounds", "calls", "minutes", "loop", "length", "interrupted"] as const;

function readPause(raw: unknown): Paused | undefined {
  const { reason, detail } = object(raw);
  const found = REASONS.find((r) => r === reason);
  return found ? { reason: found, detail: text(detail)?.trim() || pauseDetail(found) } : undefined;
}

/** A thread from what `chat_load` gave: the window's copy, with the plan, the waiting messages and the place in the events from the backend, which has the later word. A thread that was working is working still: the events it missed come next (`chat_state`), then `reconcile`. */
export function restore(id: string, loaded: LoadedThread): Thread {
  const saved = object(loaded.ui);
  const messages = list(saved["messages"]).flatMap((raw) => readMessage(raw) ?? []);
  const plan = planOf(loaded.plan) ?? [];
  const waiting = list(loaded.queued).filter((t): t is string => typeof t === "string" && t.trim() !== "");
  // A chat in line for a place is under way too: its events come when it starts.
  const running = loaded.status === "running" || loaded.status === "waiting";
  const last = messages[messages.length - 1];
  // A turn under way has an answer to put its events in.
  if (running && !(last?.role === "assistant" && last.status === "streaming")) {
    messages.push({ id: newId("m"), role: "assistant", turn: null, provider: loaded.provider, model: loaded.model, parts: [], status: "streaming", error: null, pinned: null });
  }
  const settings = readSettings(saved["settings"]);
  // The backend knows what waits; the window's copy may be from before the last change was staged, or applied.
  const changes = object(loaded.changes ?? saved["changes"]);
  const pause = readPause(saved["pause"]);
  const thread: Thread = {
    ...newThread(),
    id,
    created: typeof saved["created"] === "number" ? saved["created"] : Date.now(),
    provider: text(saved["provider"]) || loaded.provider || null,
    model: text(saved["model"]) || loaded.model || null,
    context: readChips(saved["context"]),
    messages,
    session: text(saved["session"]) ?? null,
    streaming: running,
    changed: saved["changed"] === true,
    undone: saved["undone"] === true,
    seq: loaded.seq,
  };
  if (loaded.archived) thread.archived = true;
  if (loaded.bound) thread.bound = loaded.bound;
  if (text(saved["title"])?.trim()) thread.title = text(saved["title"])!;
  if (typeof saved["follow"] === "boolean") thread.follow = saved["follow"];
  if (typeof saved["direct"] === "boolean") thread.direct = saved["direct"];
  if (typeof saved["auto"] === "boolean") thread.auto = saved["auto"];
  if (typeof saved["look"] === "boolean") thread.look = saved["look"];
  const used = usedOf(saved["used"]);
  if (used) thread.used = used;
  if (typeof saved["allowImages"] === "boolean") thread.allowImages = saved["allowImages"];
  if (Object.keys(settings).length) thread.settings = settings;
  if (typeof changes["id"] === "string" && typeof changes["count"] === "number" && changes["count"] > 0) {
    thread.changes = { id: changes["id"], count: changes["count"], paths: list(changes["paths"]).filter((p): p is string => typeof p === "string") };
  }
  if (plan.length) thread.plan = plan;
  const forks = readForks(saved["forks"], readMessage);
  if (forks.length) thread.forks = forks;
  if (waiting.length) thread.queued = waiting;
  // Held after a restart: shown with Send now / Remove, never sent by itself.
  const offline = list(saved["offline"]).flatMap((raw): OfflineMessage[] => {
    const { text: words, attachments, from } = object(raw);
    if (typeof words !== "string" || !words.trim()) return [];
    const kept = readAttachments(attachments);
    return [{ text: words, ...(kept.length ? { attachments: kept } : {}), ...readFrom(from) }];
  });
  if (offline.length) {
    thread.offline = offline.slice(0, OFFLINE_KEPT);
    thread.offlineHeld = true;
  }
  if (pause && !running) thread.pause = pause;
  return thread;
}

/** Settles a restored thread once the events it missed are in: an answer still open when the backend says the turn is over is closed the way the backend says. */
export function reconcile(thread: Thread, status: RunStatus): Thread {
  const at = thread.messages.length - 1;
  const last = thread.messages[at];
  // Its events say it is over, whatever the status was when it was read.
  if (last?.role !== "assistant" || last.status !== "streaming") return thread.streaming ? { ...thread, streaming: false } : thread;
  if (status === "running" || status === "waiting") return thread.streaming ? thread : { ...thread, streaming: true };
  const close = (answer: Answer, rest: Partial<Thread> = {}): Thread => {
    const messages = thread.messages.slice();
    messages[at] = answer;
    return { ...thread, ...rest, messages, streaming: false, stopping: false, round: undefined };
  };
  switch (status) {
    case "interrupted":
      return close({ ...last, status: "paused", error: null }, { pause: thread.pause ?? { reason: "interrupted", detail: pauseDetail("interrupted") } });
    case "paused":
      return close({ ...last, status: "paused", error: null }, { pause: thread.pause ?? { reason: "rounds", detail: "Paused. Continue to let it go on." } });
    case "error":
      return close({ ...last, status: "error", error: "The answer stopped with an error.", errorKind: "other" });
    default:
      return close({ ...last, status: "done" });
  }
}
