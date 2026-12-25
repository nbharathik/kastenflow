// The Agents view in words: who an agent is, what it does now, how things
// stand, and which group its row is in.

import type { AgentNow, AgentsNow, NoteMeta } from "../../../lib/vault/types";
import type { IconName } from "../../../ui/Icon";
import { notesLine } from "../../home/agents-today";
import { count } from "../../review/words";
import { clientWords } from "../../smart/words";

type Named = Pick<NoteMeta, "path" | "title">;

/** Names agents give themselves that read badly as they are. */
const KNOWN: Record<string, string> = { "kasten-chat": "Chat", chat: "Chat", "kasten-brainstorm": "Brainstorm", "codex-mcp-client": "Codex" };

/** What an agent that runs on a schedule is called: "routine: conference tracking". */
const ROUTINE = /^routine:\s*/i;

export const isAutomation = (client: string): boolean => ROUTINE.test(client);

/** An agent's name as a person reads it. */
export function nameOf(client: string): string {
  if (KNOWN[client]) return KNOWN[client];
  const plain = client.replace(ROUTINE, "").trim();
  // A name with words of its own is left as it is; only its first letter grows.
  return /\s/.test(plain) ? plain.charAt(0).toUpperCase() + plain.slice(1) : clientWords(plain || client);
}

export function iconOf(agent: Pick<AgentNow, "client" | "via">): IconName {
  if (isAutomation(agent.client)) return "clock";
  return agent.via === "app" ? "chat" : agent.via === "terminal" ? "code" : "agent";
}

/** Where it works from, in words. */
export function viaWords(agent: Pick<AgentNow, "client" | "via">): string {
  if (isAutomation(agent.client)) return "Runs by itself";
  return { app: "In KastenFlow", mcp: "Connected app", terminal: "In the terminal", history: "Not connected" }[agent.via];
}

const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

/** What it does now, in one line. */
export function doingWords(agent: AgentNow, notes: readonly Named[]): string {
  const doing = agent.state === "working" ? agent.doing?.words || "Working" : null;
  if (agent.access === "off") return "Turned off";
  if (agent.access === "paused") return doing ? `Paused, ${lower(doing)}` : "Paused: it can read, not write";
  if (doing) return doing;
  if (agent.state === "connected") return "Connected, nothing to do now";
  if (agent.undone) return "Its changes were undone";
  const on = notesLine({ notes: agent.pages, notesTouched: agent.pages.length }, notes);
  return on ? `Worked on ${on}` : "Not at work now";
}

const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const agents = (n: number) => `${NUMBERS[n] ?? n} agent${n === 1 ? "" : "s"}`;

/** How things stand: "Two agents are working." */
export function standing(list: readonly Pick<AgentNow, "state" | "access">[]): string {
  const on = list.filter((a) => a.access !== "off");
  const working = on.filter((a) => a.state === "working").length;
  const connected = on.filter((a) => a.state === "connected").length;
  const are = (n: number) => (n === 1 ? "is" : "are");
  if (working > 0) return `${agents(working)} ${are(working)} working.`;
  if (connected > 0) return `${agents(connected)} ${are(connected)} connected, and nothing is being changed.`;
  return "No agent is at work.";
}

/** "3 changes wait for you", or nothing. */
export const waitingWords = (n: number): string => (n === 0 ? "" : `${count(n, "change")} ${n === 1 ? "waits" : "wait"} for you`);

/** "a and b", "a, b and c", each once. */
function named(clients: readonly string[]): string {
  const names = [...new Set(clients.map(nameOf))];
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** Who is on the same page: "Claude Code and Codex are both on". The page's name follows it, as a link. */
export function togetherWords({ clients }: AgentsNow["together"][number]): string {
  // Two connections can go by one name.
  if (new Set(clients.map(nameOf)).size < 2) return `${count(clients.length, "agent")} named ${named(clients)} are on`;
  return `${named(clients)} are ${clients.length === 2 ? "both" : "all"} on`;
}

export interface AgentGroup {
  id: "now" | "automations" | "earlier" | "held";
  name: string;
  agents: AgentNow[];
}

const RANK = { working: 0, connected: 1, idle: 2 } as const;

/** The rows by group, those at work first, else in the order the core gives; a group without rows is left out. */
export function groupsOf(list: readonly AgentNow[]): AgentGroup[] {
  const sorted = [...list].sort((a, b) => RANK[a.state] - RANK[b.state]);
  const own = sorted.filter((a) => !isAutomation(a.client));
  const groups: AgentGroup[] = [
    { id: "now", name: "Now", agents: own.filter((a) => a.state !== "idle") },
    { id: "automations", name: "Automations", agents: sorted.filter((a) => isAutomation(a.client)) },
    { id: "earlier", name: "Earlier today", agents: own.filter((a) => a.state === "idle" && a.via !== "history") },
    // Not here today, and listed so that they can be let in again.
    { id: "held", name: "Held back", agents: own.filter((a) => a.state === "idle" && a.via === "history") },
  ];
  return groups.filter((g) => g.agents.length > 0);
}

/** A project's folder as words: "projects/photo-organiser" is "photo organiser". */
export const projectWords = (project: string): string => (project.split("/").pop() ?? project).replace(/[-_]+/g, " ");

/** The row that is open, found again after a connection became a session: by its key, else by its session. */
export function findOpen(list: readonly AgentNow[], open: { key: string | null; session: string | null } | null): AgentNow | null {
  if (!open) return null;
  return list.find((a) => a.key === open.key) ?? list.find((a) => a.session !== null && a.session === open.session) ?? null;
}
