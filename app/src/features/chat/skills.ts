// The person's own skills, for the "/" list of the chat: pages tagged #skill
// that are in use, as agents list them (kasten-core skills.rs). One with no
// status counts as in use. What to remember about the person ("memory") is not
// something to run, so it is not offered here.

import type { NoteMeta } from "../../lib/vault/types";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";

export interface ChatSkill {
  path: string;
  title: string;
  /** What it is for, such as "slides"; empty when it is for anything. */
  hint: string;
}

const prop = (note: NoteMeta, key: string): string => {
  const value = note.props?.[key];
  return (Array.isArray(value) ? value.join(", ") : typeof value === "string" ? value : "").trim();
};

/** The skills in use, by name. None when skills were never set up. */
export async function skillsForChat(): Promise<ChatSkill[]> {
  return useWorkspace
    .getState()
    .notes.filter((n) => n.kind !== "template" && n.tags.some((t) => t.toLowerCase() === "skill") && ["", "active"].includes(prop(n, "Status")) && prop(n, "Kind") !== "memory")
    .map((n) => ({ path: n.path, title: titleOf(n), hint: prop(n, "For").replace(/^any$/, "") }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

/** What a skill says, without its page's properties. */
export async function skillBody(path: string): Promise<string> {
  const { client } = useWorkspace.getState();
  return client ? splitFrontmatter((await client.read(path)).text).body : "";
}
