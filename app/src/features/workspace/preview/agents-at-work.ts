// The preview's agents at work. Agents connect to a vault on disk, so in a
// browser three stand-ins do: they look busy, change nothing, and take what the
// person sets for them. In the sample vault two of them have sessions, whose
// changes are the last paragraphs of pages the samples have, so that there is
// work to look at and to undo.

import type { AgentAccess, AgentMode, AgentNow, AgentsNow, Proposal, SessionInfo } from "../../../lib/vault/types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import type { Version } from "./stored";
import { newId } from "./vault-text";

/** An agent that seems to be connected. */
export interface StandIn {
  client: string;
  via: "app" | "mcp" | "terminal";
  /** Its session, when it has changed something. */
  session: string | null;
  /** What it does now; none when it only is connected. */
  words: string | null;
  path: string | null;
  /** How long ago it connected and last did something, in milliseconds. */
  since: number;
  ago: number;
}

/** What the person set for each agent, by its name. */
export interface Held {
  access: Map<string, AgentAccess>;
  own: Set<string>;
}

const MINUTE = 60_000;
const ROADMAP = "projects/photo-organiser/pages/photo-organiser-roadmap.md";
const DRAFT = "projects/note-taking-study/pages/report-draft.md";
const RELATED = "projects/note-taking-study/pages/related-work-notes.md";
const EXAMPLE = "projects/example-project/_project.md";
const WELCOME = "library/welcome-to-kasten.md";

const titleIn = (text: string) => /^title: *"?(.+?)"?$/m.exec(text)?.[1] ?? "a page";

/** The three stand-ins for a vault that starts with `files`. */
export function standInsFor(files: Readonly<Record<string, string>>): StandIn[] {
  const first = [ROADMAP, EXAMPLE, WELCOME].find((path) => path in files) ?? null;
  const second = [DRAFT, WELCOME].find((path) => path in files) ?? null;
  const named = (verb: string, path: string | null) => (path ? `${verb} “${titleIn(files[path]!)}”` : null);
  return [
    { client: "claude-code", via: "mcp", session: ROADMAP in files ? "preview-claude-code" : null, words: named("Changing", first), path: first, since: 26 * MINUTE, ago: 4_000 },
    { client: "codex", via: "mcp", session: RELATED in files ? "preview-codex" : null, words: named("Reading", second), path: second, since: 11 * MINUTE, ago: 12_000 },
    { client: "chat", via: "app", session: null, words: null, path: null, since: 3 * MINUTE, ago: 50_000 },
  ];
}

/** `text` without the last paragraph of its body; null when it has only one. */
function withoutLast(text: string): string | null {
  const { prefix, body } = splitFrontmatter(text);
  const at = body.trimEnd().lastIndexOf("\n\n");
  return at < 0 ? null : `${prefix}${body.slice(0, at)}\n`;
}

/** Versions that say the last paragraph of some sample pages is the stand-ins' work. The pages stay as they are. */
export function sampleWork(files: Readonly<Record<string, string>>, now: number, more: readonly (readonly [path: string, by: { session: string; client: string }, minutes: number])[] = []): Record<string, Version[]> {
  const out: Record<string, Version[]> = {};
  const wrote = (path: string, by: { session: string; client: string }, minutes: number) => {
    const text = files[path];
    const before = text === undefined ? null : withoutLast(text);
    if (text === undefined || before === null) return;
    const time = now - minutes * MINUTE;
    const start = time - 24 * 60 * MINUTE;
    const title = titleIn(text);
    out[path] = [
      { id: newId(start), time: start, summary: `create: ${title}`, text: before },
      { id: newId(time), time, summary: `append: ${title}`, text, ...by },
    ];
  };
  wrote(ROADMAP, { session: "preview-claude-code", client: "claude-code" }, 9);
  wrote(DRAFT, { session: "preview-claude-code", client: "claude-code" }, 6);
  wrote(RELATED, { session: "preview-codex", client: "codex" }, 4);
  for (const [path, by, minutes] of more) wrote(path, by, minutes);
  return out;
}

export interface Seen {
  now: number;
  since: number;
  standIns: readonly StandIn[];
  sessions: readonly SessionInfo[];
  /** The pages each session changed. */
  pages: ReadonlyMap<string, readonly string[]>;
  proposals: readonly Proposal[];
  /** The mode that holds for a project, or for the vault. */
  modeFor(project: string | null): AgentMode;
  held: Held;
  /** The sessions trusted, each until when. */
  trust: Readonly<Record<string, number>>;
}

const RANK = { working: 0, connected: 1, idle: 2 } as const;
const projectOf = (path: string | null | undefined) => /^projects\/([^/]+)\//.exec(path ?? "")?.[1] ?? null;

/** Everyone at work or lately at work, as the core's `agents_now` tells it. */
export function agentsIn(seen: Seen): AgentsNow {
  const { now, held, trust } = seen;
  const about = (client: string, session: SessionInfo | undefined, doing: AgentNow["doing"]) => {
    const pages = [...(session ? (seen.pages.get(session.id) ?? []) : [])];
    const project = projectOf(doing?.path ?? pages[0]);
    const until = session ? (trust[session.id] ?? 0) : 0;
    const ownMode = held.own.has(client) ? ("review" as const) : null;
    return {
      client, doing, project, pages, ownMode,
      session: session?.id ?? null,
      mode: ownMode ?? seen.modeFor(project),
      access: held.access.get(client) ?? ("on" as const),
      trustedUntil: until > now ? until : null,
      waiting: session ? seen.proposals.filter((p) => p.session === session.id && p.status === "pending").length : 0,
      changes: session?.commits ?? 0,
      undone: session?.undone ?? false,
    };
  };
  const agents: AgentNow[] = seen.standIns.map((s) => {
    const access = held.access.get(s.client) ?? "on";
    const doing = s.words && access === "on" ? { words: s.words, path: s.path, at: now - s.ago } : null;
    const session = seen.sessions.find((x) => x.id === s.session);
    return { ...about(s.client, session, doing), key: `preview-${s.client}`, via: s.via, state: doing ? "working" : access === "off" ? "idle" : "connected", started: now - s.since, lastSeen: now - s.ago };
  });
  for (const session of seen.sessions) {
    if (session.last < seen.since || agents.some((a) => a.session === session.id)) continue;
    agents.push({ ...about(session.client, session, null), key: session.id, via: "history", state: "idle", started: session.started, lastSeen: session.last });
  }
  for (const [client, access] of held.access) {
    if (access === "on" || agents.some((a) => a.client === client)) continue;
    agents.push({ ...about(client, undefined, null), key: `held-${client}`, via: "history", state: "idle", started: 0, lastSeen: 0 });
  }
  agents.sort((a, b) => RANK[a.state] - RANK[b.state] || b.lastSeen - a.lastSeen);
  return { agents, together: togetherIn(agents) };
}

/** The pages more than one connected agent is on. */
function togetherIn(agents: readonly AgentNow[]): AgentsNow["together"] {
  const on = new Map<string, Set<string>>();
  for (const agent of agents) {
    if (agent.state === "idle" || agent.undone) continue;
    for (const path of new Set([...agent.pages, ...(agent.doing?.path ? [agent.doing.path] : [])])) on.set(path, (on.get(path) ?? new Set()).add(agent.key));
  }
  const clientOf = new Map(agents.map((a) => [a.key, a.client]));
  return [...on].filter(([, keys]) => keys.size > 1).map(([path, keys]) => ({ path, clients: [...keys].map((key) => clientOf.get(key)!) }));
}
