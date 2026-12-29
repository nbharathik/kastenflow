// How a turn changes a thread: the question asked, the answer that streams in
// event by event, a message sent meanwhile, and the ways it ends. Pure
// functions from one thread to the next, so the store stays small and the
// rules are easy to test.

import { pausedOf, planOf, queuedOf, retryOf, roundOf, usedOf } from "./thread-events";
import { bare, newId, originOf, type Answer, type Part, type SentAlong, type SentAttachment, type Thread, type UserMessage } from "./thread";
import type { ChatEvent, ChatTurn, ToolResult } from "./types";

/** A message sent: the question, and an answer waiting for its turn. `byDefault`: the model is the provider's own. */
export function startTurn(thread: Thread, text: string, provider: string, model: string, attachments: SentAttachment[] = [], from: readonly string[] = [], byDefault = false): Thread {
  const question: UserMessage = { id: newId("m"), role: "user", text, context: thread.context.map(bare), ...(attachments.length ? { attachments } : {}), ...(from.length ? { from: [...from] } : {}) };
  const answer: Answer = { id: newId("m"), role: "assistant", turn: null, provider, model, parts: [], status: "streaming", error: null, pinned: null, startedAt: Date.now(), ...(byDefault ? { byDefault } : {}) };
  // The automatic selection was for this question: it is gone once sent. Kept snippets stay.
  const context = thread.context.some((c) => c.kind === "selection" && originOf(c) === "auto") ? thread.context.filter((c) => !(c.kind === "selection" && originOf(c) === "auto")) : thread.context;
  return { ...thread, context, provider, model, messages: [...thread.messages, question, answer], streaming: true, stopping: false, pause: undefined, round: undefined };
}

/** Carries on a paused answer in place: it streams again, under the turn the backend names next. */
export function continued(thread: Thread): Thread {
  const at = thread.messages.length - 1;
  const answer = thread.messages[at];
  if (!thread.pause || answer?.role !== "assistant" || answer.status !== "paused") return thread;
  return withAnswer(thread, at, { ...answer, status: "streaming", turn: null, error: null }, { streaming: true, stopping: false, pause: undefined });
}

/** A message sent while the model works: it waits for the next step, shown as pending. */
export const queueMessage = (thread: Thread, text: string): Thread => (thread.queued?.includes(text) ? thread : { ...thread, queued: [...(thread.queued ?? []), text] });

/** Keeps, with the answer being written, what went with a message sent to it on its way. */
export function sentAlong(thread: Thread, went: SentAlong): Thread {
  const at = thread.messages.length - 1;
  const answer = thread.messages[at];
  if (answer?.role !== "assistant" || (went.context.length === 0 && !went.attachments?.length && !went.from?.length)) return thread;
  return withAnswer(thread, at, { ...answer, along: [...(answer.along ?? []), went] });
}

/** Where the answer to `turn` is: its own, else the one still waiting for a turn. */
function answerAt(thread: Thread, turn: string): number {
  for (let i = thread.messages.length - 1; i >= 0; i--) {
    const m = thread.messages[i]!;
    if (m.role === "assistant" && m.turn === turn) return i;
  }
  const last = thread.messages.length - 1;
  const waiting = thread.messages[last];
  return waiting?.role === "assistant" && waiting.turn === null && waiting.status === "streaming" ? last : -1;
}

function withAnswer(thread: Thread, at: number, answer: Answer, rest: Partial<Thread> = {}): Thread {
  const messages = thread.messages.slice();
  messages[at] = answer;
  return { ...thread, ...rest, messages };
}

/** `chat_send` answered: the waiting answer takes its turn, the thread its session. `asked` is the answer made for the
 * message, when it is known: it takes the turn even when it was stopped before the turn began. */
export function turnStarted(thread: Thread, started: ChatTurn, asked?: string): Thread {
  const made = asked === undefined ? -1 : thread.messages.findIndex((m) => m.id === asked && m.role === "assistant" && m.turn === null);
  const at = made < 0 ? answerAt(thread, started.turn) : made;
  const session = thread.session === started.session ? {} : { session: started.session };
  if (at < 0) return { ...thread, ...session };
  const answer = thread.messages[at] as Answer;
  return answer.turn === started.turn ? { ...thread, ...session } : withAnswer(thread, at, { ...answer, turn: started.turn }, session);
}

/** The backend says `turn` still works although its answer was ended here: it streams again, so what comes next is seen. */
export function stillWorking(thread: Thread, turn: string): Thread {
  const at = thread.messages.length - 1;
  const answer = thread.messages[at];
  if (answer?.role !== "assistant" || answer.turn !== turn || answer.status === "streaming") return thread;
  return withAnswer(thread, at, { ...answer, status: "streaming", error: null }, { streaming: true, stopping: false });
}

/** Whether the answer under way has taken up a message with these words. */
export function tookUp(thread: Thread, text: string): boolean {
  const last = thread.messages[thread.messages.length - 1];
  return last?.role === "assistant" && last.parts.some((p) => p.kind === "steer" && p.text === text);
}

/** Ends the answer under way from this side: `chat_send` failed, or a
 * stopped turn's done never came. */
export function endTurn(thread: Thread, status: "stopped" | "error", error: string | null = null): Thread {
  const at = thread.messages.length - 1;
  const answer = thread.messages[at];
  // Stopped, what waited for a next step will not be read.
  const done = { streaming: false, stopping: false, round: undefined, waiting: undefined, ...(status === "stopped" ? { queued: undefined } : {}) };
  if (answer?.role !== "assistant" || answer.status !== "streaming") return { ...thread, ...done };
  return withAnswer(thread, at, { ...answer, status, error }, done);
}

/** The answer's parts with `text` added to the text streaming now. */
function appendText(parts: Part[], text: string): Part[] {
  const last = parts[parts.length - 1];
  if (last?.kind === "text") return [...parts.slice(0, -1), { kind: "text", text: last.text + text }];
  return [...parts, { kind: "text", text }];
}

/** The parts with a tool's result on its row: the first with that id that still waits for one (some servers count their
 * calls from the start again at every step, so an id can come back), else the last with that id. */
function withResult(parts: Part[], result: ToolResult, pictures?: string[]): Part[] {
  const shown = pictures && pictures.length > 0 ? { pictures } : {};
  let at = parts.findIndex((p) => p.kind === "tool" && p.call.id === result.id && p.result === null);
  if (at < 0) at = parts.reduce((last, p, i) => (p.kind === "tool" && p.call.id === result.id ? i : last), -1);
  if (at < 0) return [...parts, { kind: "tool", call: { id: result.id, name: "", input: null }, result, ...shown }];
  const next = parts.slice();
  next[at] = { ...(parts[at] as Extract<Part, { kind: "tool" }>), result, ...shown };
  return next;
}

/** One streamed event taken into the thread. Events for a turn that has
 * ended, or that the thread never started, change nothing (but for what a
 * stopped turn's last tool did); an event with a number the thread has taken in
 * already (a window catching up may see one twice) changes nothing either. */
export function applyEvent(thread: Thread, event: ChatEvent): Thread {
  if (event.seq !== undefined && thread.seq !== undefined && event.seq <= thread.seq) return thread;
  const next = applyOne(thread, event);
  return event.seq !== undefined && next.seq !== event.seq ? { ...next, seq: event.seq } : next;
}

/** The turn's answer with `retry` gone: the answer went on, so the line about trying again is over. */
const settled = (answer: Answer): Answer => (answer.retry ? { ...answer, retry: undefined } : answer);

/** The turn is over, for now: no step, nothing tried again. */
const over = { streaming: false, stopping: false, round: undefined, waiting: undefined };

/** What a tool's result changes: its row, and that the thread wrote to the vault. */
function tookResult(thread: Thread, at: number, answer: Answer, result: ToolResult, pictures?: string[]): Thread {
  // A staged change is held back: nothing was written yet. A tool that only told of pages wrote none.
  const wrote = result.ok && !result.staged && !result.seen && result.paths.length > 0;
  return withAnswer(thread, at, { ...settled(answer), parts: withResult(answer.parts, result, pictures) }, wrote ? { changed: true, undone: false } : {});
}

const staged = (event: ChatEvent): Pick<Thread, "changes"> => ({ changes: event.changes && event.changes.count > 0 ? event.changes : undefined });

/** An answer stopped here while its tool was still at work: the tool is let finish, so how it went and what it changed is
 * taken in, and can be undone. Nothing else of the turn is shown. */
function afterStop(thread: Thread, at: number, answer: Answer, event: ChatEvent): Thread {
  if (event.kind === "toolResult" && event.result) return tookResult(thread, at, answer, event.result, event.pictures);
  if (event.kind === "changes") return withAnswer(thread, at, answer, staged(event));
  return thread;
}

function applyOne(thread: Thread, event: ChatEvent): Thread {
  // What the chat has used is the thread's own: it counts whatever became of the answer.
  if (event.kind === "used") return { ...thread, used: usedOf(event.used) ?? thread.used };
  const at = answerAt(thread, event.turn);
  if (at < 0) return thread;
  const found = thread.messages[at] as Answer;
  if (found.status === "stopped") return afterStop(thread, at, found, event);
  if (found.status !== "streaming") return thread;
  const answer: Answer = found.turn === event.turn ? found : { ...found, turn: event.turn };
  switch (event.kind) {
    case "text":
      return event.text ? withAnswer(thread, at, { ...settled(answer), parts: appendText(answer.parts, event.text) }) : withAnswer(thread, at, answer);
    case "tool":
      if (!event.tool) return withAnswer(thread, at, answer);
      return withAnswer(thread, at, { ...settled(answer), parts: [...answer.parts, { kind: "tool", call: event.tool, result: null }] });
    case "toolResult":
      return event.result ? tookResult(thread, at, answer, event.result, event.pictures) : withAnswer(thread, at, answer);
    case "approval": {
      // A coding agent asks (or its question was answered or ended): one card per question, kept up to date.
      const ask = event.approval;
      if (!ask) return withAnswer(thread, at, answer);
      const i = answer.parts.findIndex((p) => p.kind === "approval" && p.ask.id === ask.id);
      const card: Part = { kind: "approval", ask };
      const parts: Part[] = i < 0 ? [...answer.parts, card] : answer.parts.map((p, j) => (j === i ? card : p));
      return withAnswer(thread, at, { ...settled(answer), parts });
    }
    case "changes":
      return withAnswer(thread, at, answer, staged(event));
    case "done":
      // Stopped: what waited for a next step will not be read.
      return withAnswer(thread, at, { ...settled(answer), status: event.stopped ? "stopped" : "done" }, event.stopped ? { ...over, queued: undefined } : over);
    case "error": {
      // What waited stays: it is taken up when the thread goes on.
      const detail = event.errorDetail?.trim();
      return withAnswer(thread, at, { ...settled(answer), status: "error", error: event.error?.trim() || "The answer stopped with an error.", errorKind: event.errorKind ?? "other", ...(detail ? { errorDetail: detail } : {}) }, over);
    }
    case "paused": {
      // Short of its end for a reason that is no failure: it can go on from here.
      return withAnswer(thread, at, { ...settled(answer), status: "paused", error: null }, { ...over, pause: pausedOf(event) });
    }
    case "plan": {
      // The whole plan each time; an empty one clears it.
      const items = planOf(event.plan);
      return withAnswer(thread, at, answer, items ? { plan: items.length ? items : undefined } : {});
    }
    case "queued": {
      const sent = queuedOf(event);
      if (!sent) return withAnswer(thread, at, answer);
      // Waiting: a pending bubble. Taken up: it joins the answer where the model read it.
      if (!sent.delivered) return withAnswer(thread, at, answer, { queued: queueMessage(thread, sent.text).queued });
      const waiting = (thread.queued ?? []).filter((text, i, all) => text !== sent.text || all.indexOf(text) !== i);
      return withAnswer(thread, at, { ...answer, parts: [...answer.parts, { kind: "steer", text: sent.text }] }, { queued: waiting.length ? waiting : undefined });
    }
    case "round":
      return withAnswer(thread, at, answer, { round: roundOf(event) ?? thread.round });
    case "waiting": {
      // In line for a free place: said once, and its place kept up to date.
      const waiting = { n: typeof event.n === "number" && event.n > 0 ? event.n : 1, text: event.text?.trim() || "Waiting for another chat to finish" };
      const same = thread.waiting?.n === waiting.n && thread.waiting.text === waiting.text;
      return same ? withAnswer(thread, at, answer) : withAnswer(thread, at, answer, { waiting });
    }
    case "started":
      return withAnswer(thread, at, answer, { waiting: undefined });
    case "notice": {
      const said = event.text?.trim();
      if (!said) return withAnswer(thread, at, answer);
      if (retryOf(event)) return withAnswer(thread, at, answer.retry === said ? answer : { ...answer, retry: said });
      const kept = event.withheld?.length ? { ...answer, withheld: [...new Set([...(answer.withheld ?? []), ...event.withheld])] } : answer;
      if (answer.notice === said) return withAnswer(thread, at, kept);
      return withAnswer(thread, at, { ...kept, notice: answer.notice ? `${answer.notice} ${said}` : said });
    }
    default:
      return thread;
  }
}
