// The preview's stand-in for an agent that edits the page it is asked about:
// a message such as "tidy this page" changes some of its blocks in two goes,
// so that a change to an open page can be seen without an AI provider.

import type { NoteFile, VaultClient } from "../../../lib/vault/types";
import { blocksOf } from "../../changes/blocks";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import type { ChatEvent, ChatRequest, ToolResult } from "../types";

type Agent = { session: string; client: string };

/** What the preview's vault adds for this (memory-agents.ts). */
interface PageVault extends VaultClient {
  agentEdit?(agent: Agent, path: string, body: string): Promise<NoteFile>;
}

const ASKED = /\b(tidy|edit|improve|rewrite|change|shorten|fix)\b.*\bpage\b/i;

/** The page a message asks to change, if it does. */
export function pageAsk(request: ChatRequest): string | null {
  const page = request.context?.find((chip) => chip.kind === "note")?.ref[0];
  return page && ASKED.test(request.text) ? page : null;
}

/** The first go changes a word of the first paragraph, the second adds a block at the end. */
export function tidied(body: string, go: number): string {
  if (go > 0) return `${body.trimEnd()}\n\nNext: read it once more tomorrow.\n`;
  const first = blocksOf(body).find((block) => block.kind === "paragraph");
  if (!first) return `In short: a page to fill.\n\n${body}`;
  return `${body.slice(0, first.start)}In short: ${body.slice(first.start)}`;
}

interface PageTurn {
  vault: VaultClient | null;
  path: string;
  agent: Agent;
  say(event: Omit<ChatEvent, "chat" | "turn">): void;
  stream(text: string): Promise<boolean>;
  pause(): Promise<void>;
  id(): string;
}

/** Plays the turn. False when it was stopped. */
export async function playPage({ vault, path, agent, say, stream, pause, id }: PageTurn): Promise<boolean> {
  if (!(await stream("I'll tidy this page: a short start first, then what comes next.\n\n"))) return false;
  for (let go = 0; go < 2; go++) {
    const tool = id();
    say({ kind: "tool", tool: { id: tool, name: "edit_note", input: { path } } });
    await pause();
    let result: ToolResult;
    try {
      const client = vault as PageVault | null;
      if (!client?.agentEdit) throw new Error("no page can be changed here");
      const { body } = splitFrontmatter((await client.read(path)).text);
      const note = await client.agentEdit(agent, path, tidied(body, go));
      result = { id: tool, ok: true, summary: `Edited “${note.meta.title}”`, paths: [path] };
    } catch (err) {
      result = { id: tool, ok: false, summary: `Could not edit the page: ${err instanceof Error ? err.message : String(err)}`, paths: [] };
    }
    say({ kind: "toolResult", result });
  }
  return stream("Done. Keep or undo it on the page.");
}
