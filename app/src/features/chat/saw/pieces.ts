// What went out in a chat, read from the saved chat itself: what was attached
// to each message, and what the tools that read told the model. It is for the
// person only and is made anew each time it is looked at.

import { chipPaths } from "../hidden-chips";
import type { Answer, Message, SentAlong, Thread, UserMessage } from "../thread";
import type { Fork } from "../thread-versions";
import { describeCall } from "../transcript";
import type { ContextChip } from "../types";

export interface Piece {
  id: string;
  /** What it was, so the row can show an icon. */
  kind: ContextChip["kind"] | "read";
  /** The page or file it was from; null for a list or an attached file. */
  path: string | null;
  /** What to call it when its page is gone, or when it has none. */
  label: string;
  /** Which part of it, or how it was read. */
  detail: string;
  service: string;
  model: string;
  /** When it last went; null in a chat kept before times were. */
  at: number | null;
  /** How often it went. */
  times: number;
}

/** Tools that only read, for a chat kept before their results said what they told: the app's own, and a coding agent's. */
const READS = /^(?:mcp__\w+?__|kasten_)?(?:(?:read|get|list|search|query|find|view|check|export)(?:_|$)|(?:Read|Grep|Glob|grep|glob|LS)$)/;

/** The start of selected text, on one line. */
const start = (text: string) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 90 ? `${line.slice(0, 90).trimEnd()}…` : line;
};

const WHOLE: Partial<Record<ContextChip["kind"], string>> = { board: "The board", deck: "The deck", slide: "A slide", diagram: "The diagram", latex: "The LaTeX file", tag: "The list of pages with this tag", search: "What this search found", attachment: "An attached file" };

function detailOf(chip: ContextChip): string {
  if (chip.selection) return `Selected text: ${start(chip.selection.text)}`;
  if (chip.kind === "pdf") {
    const pages = chip.ref.find((r) => r.startsWith("pages:"))?.slice(6);
    return pages ? `Pages ${pages}` : "Highlights";
  }
  return WHOLE[chip.kind] ?? "The page";
}

type Found = Pick<Piece, "kind" | "path" | "label" | "detail">;

function attached({ context, attachments, from }: SentAlong, withheld: ReadonlySet<string>): Found[] {
  const chips = context.flatMap((chip): Found[] => {
    const detail = detailOf(chip);
    const paths = chipPaths(chip);
    if (paths.length === 0) return [{ kind: chip.kind, path: null, label: chip.label, detail }];
    return paths.filter((path) => !withheld.has(path)).map((path) => ({ kind: chip.kind, path, label: chip.kind === "cards" ? "" : chip.label, detail }));
  });
  const files = (attachments ?? []).filter((file) => !withheld.has(file.name)).map((file): Found => ({ kind: "attachment", path: null, label: file.name, detail: file.kind === "image" ? "An attached picture" : "An attached file" }));
  const quoted = (from ?? []).filter(Boolean).map((path): Found => ({ kind: "selection", path, label: "", detail: "A passage in your message" }));
  return [...chips, ...files, ...quoted];
}

function read(answer: Answer): Found[] {
  return answer.parts.flatMap((part): Found[] => {
    if (part.kind !== "tool" || !part.result?.ok) return [];
    const { call, result } = part;
    if (!result.seen && !READS.test(call.name)) return [];
    const said = result.summary.trim() || describeCall(call.name, call.input);
    const paths = result.seen ?? result.paths;
    // A list that named no page is still something the AI was told.
    return paths.length > 0 ? paths.map((path) => ({ kind: "read", path, label: "", detail: said })) : [{ kind: "read", path: null, label: said, detail: "" }];
  });
}

/** The messages of every version of the chat: another way it went was sent too. */
function* conversations(messages: readonly Message[], forks: readonly Fork[] = []): Generator<readonly Message[]> {
  yield messages;
  for (const fork of forks) for (const version of fork.versions) if (version) yield* conversations(version.messages, version.forks);
}

/** What went out for `question` and while its answer was written, oldest first. An answer the app refused before anything went has no turn. */
function wentWith(question: UserMessage | null, answer: Answer): Found[] {
  if (answer.turn === null && answer.parts.length === 0) return [];
  const withheld = new Set(answer.withheld);
  return [...[...(question ? [question] : []), ...(answer.along ?? [])].flatMap((one) => attached(one, withheld)), ...read(answer)];
}

/** The pages and pieces that went out in `thread`, newest first; the same piece to the same service is one, with how often it went. */
export function whatTheAiSaw(thread: Pick<Thread, "messages" | "forks">): Piece[] {
  const all: (Piece & { order: number })[] = [];
  let order = 0;
  for (const messages of conversations(thread.messages, thread.forks)) {
    messages.forEach((answer, i) => {
      if (answer.role !== "assistant") return;
      const before = messages[i - 1];
      for (const found of wentWith(before?.role === "user" ? before : null, answer)) {
        all.push({ ...found, id: "", service: answer.provider, model: answer.model, at: answer.startedAt ?? null, times: 1, order: order++ });
      }
    });
  }
  all.sort((a, b) => (b.at ?? 0) - (a.at ?? 0) || b.order - a.order);
  const byKey = new Map<string, Piece>();
  for (const { order: _order, ...piece } of all) {
    const id = JSON.stringify([piece.kind, piece.path ?? piece.label, piece.detail, piece.service, piece.model]);
    const same = byKey.get(id);
    if (same) same.times++;
    else byKey.set(id, { ...piece, id });
  }
  return [...byKey.values()];
}
