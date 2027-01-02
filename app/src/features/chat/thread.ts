// A chat thread as the window keeps it: the messages, each answer's text and
// tool rows in the order they streamed, and the agent session the thread
// runs in; with its name, its chips and what is searched in it. How a turn
// changes it is in thread-turn.ts.

import type { AttachKind, Binding, Paused, PlanItem } from "./agent-types";
import type { Approval } from "./agents/types";
import type { Fork } from "./thread-versions";
import type { ChangesInfo, ContextChip, FailKind, GenerationSettings, ToolCall, ToolResult, Used } from "./types";

/** Why a chip is on a thread: "auto" follows the page being looked at and is
 * swapped when that changes; "pinned" was an auto chip kept; "added" was
 * chosen by the person. Only the window knows; `bare` leaves it out. */
export type ChipOrigin = "auto" | "pinned" | "added";

/** A context chip on a thread. Threads saved before chips were counted no
 * more may still carry a `chars` estimate; `bare` leaves it out. */
export interface Chip extends ContextChip {
  origin?: ChipOrigin;
}

/** A chip without an origin was added by the person. */
export const originOf = (chip: Chip): ChipOrigin => chip.origin ?? "added";

/** A piece of an answer: its text, a tool call, or a message the person sent while it worked and it took up at its next step. */
export type Part =
  | { kind: "text"; text: string }
  /** `pictures` are what the tool drew (`data:` URLs), kept for this window only: they are not saved with the chat. */
  | { kind: "tool"; call: ToolCall; result: ToolResult | null; pictures?: string[] }
  | { kind: "steer"; text: string }
  /** A coding agent's question, with Allow and Deny; it is updated in place as it is answered. */
  | { kind: "approval"; ask: Approval };

/** A file or picture that went with a message. */
export interface SentAttachment {
  id: string;
  name: string;
  kind: AttachKind;
  /** What its chip said. */
  label: string;
  /** A picture drawn small (a blob: address, for this session only). */
  thumb?: string;
}

export interface UserMessage {
  id: string;
  role: "user";
  text: string;
  /** What the thread was grounded in when it was sent. */
  context: ContextChip[];
  /** What went with it. */
  attachments?: SentAttachment[];
  /** The pages and files its words quote, when the window put a passage in them. */
  from?: string[];
}

/** What went with a message that was sent while an answer was being written. */
export type SentAlong = Pick<UserMessage, "context" | "attachments" | "from">;

/** `paused`: it stopped short for a reason that is not a failure, and can go on. */
export type AnswerStatus = "streaming" | "done" | "stopped" | "error" | "paused";

export interface Answer {
  id: string;
  role: "assistant";
  /** The turn it answers; null until `chat_send` or its first event names it. */
  turn: string | null;
  provider: string;
  model: string;
  /** The model was the provider's own, not one picked for the chat: asked again, the question takes what is set there by then. */
  byDefault?: boolean;
  parts: Part[];
  status: AnswerStatus;
  error: string | null;
  /** What kind of failure the error is, so the message can offer a way on. */
  errorKind?: FailKind;
  /** The technical text behind the error, shown folded. */
  errorDetail?: string;
  /** Something the person should know about how it was asked, such as a
   * setting the model did not take. */
  notice?: string;
  /** What was attached and not sent, being hidden from AI: by path or file name. */
  withheld?: string[];
  /** What went with the messages it took up on its way. */
  along?: SentAlong[];
  /** "Connection dropped, trying again (2 of 4)": there while it tries, gone once the answer goes on. */
  retry?: string;
  /** The card it was pinned as. */
  pinned: string | null;
  /** When it began, for the time shown while it works. */
  startedAt?: number;
}

export type Message = UserMessage | Answer;

/** A message that waits for the connection to come back. */
export interface OfflineMessage {
  text: string;
  attachments?: SentAttachment[];
  /** As a sent message's. */
  from?: string[];
}

export interface Thread {
  id: string;
  created: number;
  /** Chosen for this thread; null takes the last one used. */
  provider: string | null;
  model: string | null;
  context: Chip[];
  messages: Message[];
  /** Its agent session, once the first turn has started. */
  session: string | null;
  streaming: boolean;
  /** Stop was pressed; the turn's done has not come yet. */
  stopping: boolean;
  /** A tool of its session wrote to the vault. */
  changed: boolean;
  /** Its session's changes were undone. */
  undone: boolean;
  /** What it has staged for the person to review and has not applied yet;
   * absent when nothing waits. */
  changes?: ChangesInfo;
  /** On Auto: its writes are made at once instead of waiting as staged
   * changes. Off unless set. */
  direct?: boolean;
  /** On Balanced: small writes to the page or deck in front are applied when the
   * turn ends, larger ones wait as staged changes (changes/auto.ts). Off unless set. */
  auto?: boolean;
  /** "Look only": the model is given no tool that writes. Off unless set. */
  look?: boolean;
  /** What the whole chat has used, as its providers report it; absent while none has said. */
  used?: Used;
  /** What it answers with, set in the Advanced popover; unset takes what was
   * last used with its model (prefs.ts). */
  settings?: GenerationSettings;
  /** Whether its page chip follows the page being looked at; on unless false. */
  follow?: boolean;
  /** Pictures go to its model although it is not known to read them (a local server's). */
  allowImages?: boolean;
  /** The name the person gave it, instead of its first question. */
  title?: string;
  /** Why its turn stopped short and can go on; absent otherwise. */
  pause?: Paused;
  /** The assistant's plan for a long task, as it last updated it. */
  plan?: PlanItem[];
  /** Messages sent while it worked, waiting for its next step. */
  queued?: string[];
  /** Messages written while offline, sent when the connection returns. Only this window holds them (its saved copy too). */
  offline?: OfflineMessage[];
  /** `offline` came back from an earlier run: it waits for "Send now" or "Remove" and is never sent by itself. */
  offlineHeld?: boolean;
  /** Earlier versions of the conversation from a question on (thread-versions.ts); absent when nothing was asked again. */
  forks?: Fork[];
  /** The step the model is on while it works. */
  round?: number;
  /** The last event of the backend's count taken in, so an event seen twice counts once. */
  seq?: number;
  /** In line for a free place while other chats work: `n` is its place. Gone once it starts. */
  waiting?: { n: number; text: string };
  /** Moved out of the list by its size (it is still saved and opens). */
  archived?: boolean;
  /** What it is tied to, when it is. The backend keeps the tie; this is its last word. */
  bound?: Binding | null;
}

export type ThreadStatus = "working" | "waiting" | "paused" | "interrupted" | "done" | "failed" | "idle";

/** Where a thread is, for its list and the dots: working, stopped short, finished well or not. */
export function threadStatus(thread: Thread): ThreadStatus {
  if (thread.waiting) return "waiting";
  if (thread.streaming) return "working";
  if (thread.pause) return thread.pause.reason === "interrupted" ? "interrupted" : "paused";
  const last = thread.messages[thread.messages.length - 1];
  if (last?.role !== "assistant") return "idle";
  return last.status === "error" ? "failed" : last.status === "done" ? "done" : "idle";
}

/** Whether the thread's page chip follows the page in front. */
export const following = (thread: Pick<Thread, "follow">): boolean => thread.follow !== false;

/** What the message box and its bar read of a thread: nothing that changes
 * per streamed frame, so they draw only when one of these does. */
export type ComposerThread = Pick<Thread, "id" | "provider" | "model" | "settings" | "context" | "follow" | "allowImages" | "streaming" | "stopping" | "direct" | "auto" | "look">;

const COMPOSER_KEYS = ["id", "provider", "model", "settings", "context", "follow", "allowImages", "streaming", "stopping", "direct", "auto", "look"] as const;

/** The thread's `ComposerThread`: a new object each time, to be compared field by field (`useShallow`). */
export function composerOf(thread: Thread | undefined): ComposerThread | undefined {
  if (!thread) return undefined;
  const slice = {} as Record<string, unknown>;
  for (const key of COMPOSER_KEYS) slice[key] = thread[key];
  return slice as unknown as ComposerThread;
}

let seq = 0;

/** An id this window has not used: time, a counter and some randomness. */
export function newId(prefix: string): string {
  const random = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(36).padStart(2, "0")).join("");
  return `${prefix}-${Date.now().toString(36)}${(++seq).toString(36)}${random}`;
}

export function newThread(options: { id?: string; context?: Chip[]; provider?: string | null; model?: string | null; follow?: boolean } = {}): Thread {
  return {
    id: options.id ?? newId("chat"),
    created: Date.now(),
    provider: options.provider ?? null,
    model: options.model ?? null,
    context: options.context ?? [],
    messages: [],
    session: null,
    streaming: false,
    stopping: false,
    changed: false,
    undone: false,
    ...(options.follow === false ? { follow: false } : {}),
  };
}

/** Nothing asked and nothing waiting to be: there is nothing in it to list, to save or to put away. */
export const isEmptyThread = (thread: Pick<Thread, "messages" | "offline">): boolean => thread.messages.length === 0 && !thread.offline?.length;

/** The name the person gave the thread, else the first thing asked (or written offline, to be asked). */
export function threadTitle(thread: Thread): string {
  if (thread.title?.trim()) return thread.title.trim();
  const first = thread.messages.find((m): m is UserMessage => m.role === "user") ?? thread.offline?.[0];
  const text = first?.text.replace(/\s+/g, " ").trim() ?? "";
  if (!text) return "New chat";
  return text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text;
}

/** Whether the thread's name, or anything said in it, holds `query` (any case). */
export function matchesThread(thread: Thread, query: string): boolean {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return true;
  if (threadTitle(thread).toLowerCase().includes(wanted)) return true;
  return thread.messages.some((m) => (m.role === "user" ? m.text : answerText(m)).toLowerCase().includes(wanted));
}

/** A short stable hash of a selected text, so the same snippet is one chip. */
const hashOf = (text: string): string => {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

/** A chip's identity: two chips naming the same thing are one. A selection is told apart by where it is from and its words. */
export const chipKey = (chip: ContextChip) => {
  const { selection } = chip;
  if (chip.kind === "selection" && selection) return `selection:${selection.source.kind}:${selection.source.path}:${selection.source.id ?? ""}:${hashOf(selection.text)}`;
  return `${chip.kind}:${chip.ref.join("\u0000")}`;
};

/** A chip as the request sends it. A selection says whether it was kept ("Add to chat") or is the automatic one. */
export const bare = (chip: Chip): ContextChip => {
  const { kind, label, ref, selection } = chip;
  if (kind === "selection" && selection) return { kind, label, ref: [], selection: { ...selection, pinned: originOf(chip) !== "auto" } };
  return { kind, label, ref: [...ref] };
};

/** `context` with the followed page swapped: the "auto" chips go, and `next`
 * comes in as the one auto chip, unless the person already has that very
 * thing there (pinned or added), which then stays as it is. The automatic
 * selection chip is not the page's: it has its own rules (selection/chip.ts). */
export function followChips(context: readonly Chip[], next: Chip | null): Chip[] {
  const autos = context.filter((chip) => originOf(chip) === "auto" && chip.kind !== "selection");
  const kept = context.filter((chip) => originOf(chip) !== "auto" || chip.kind === "selection");
  const wanted = next && !kept.some((chip) => chipKey(chip) === chipKey(next)) ? next : null;
  // The same chip is there already: nothing changes, not even the array.
  if (autos.length === (wanted ? 1 : 0) && (!wanted || chipKey(autos[0]!) === chipKey(wanted))) return context as Chip[];
  return wanted ? [{ ...wanted, origin: "auto" }, ...kept] : kept;
}

/** How many of the questions in `messages` (before `upTo`) the backend still
 * has in its conversation: those whose answer said something or finished. A
 * turn that failed or was stopped before saying anything leaves no trace
 * there. */
export function rememberedQuestions(messages: readonly Message[], upTo = messages.length): number {
  let count = 0;
  for (let i = 0; i < Math.min(upTo, messages.length); i++) {
    const asked = messages[i];
    const answer = messages[i + 1];
    if (asked?.role !== "user") continue;
    if (answer?.role === "assistant" && (answer.parts.length > 0 || answer.status === "done")) count++;
  }
  return count;
}

/** The newest question of the thread. */
export function lastQuestion(thread: Pick<Thread, "messages"> | undefined): UserMessage | undefined {
  const messages = thread?.messages ?? [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role === "user") return m;
  }
  return undefined;
}

/** Whether the turn ended well with nothing said: no words, no tool call, nothing taken up. */
export const isEmptyAnswer = (answer: Answer): boolean => answer.status === "done" && !answer.parts.some((p) => p.kind !== "text" || p.text.trim() !== "");

/** The answer's text, its tool rows left out: the text around each tool
 * call as paragraphs of their own. */
export const answerText = (answer: Answer) =>
  answer.parts
    .flatMap((p) => (p.kind === "text" && p.text.trim() ? [p.text.trim()] : []))
    .join("\n\n");
