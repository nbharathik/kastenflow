// The person's own skills, for the "/" list of the chat: the ones that
// are switched on, as the Skills view and every agent have them. What to remember about the person ("memory") is not
// something to run, so it is not offered here.

import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { activeSkills } from "../skills/for-chat";
import { useWorkspace } from "../workspace/store";

export interface ChatSkill {
  path: string;
  title: string;
  /** What it is for, such as "slides"; empty when it is for anything. */
  hint: string;
}

/** The skills in use, by name. None when there are none yet. */
export async function skillsForChat(): Promise<ChatSkill[]> {
  return activeSkills()
    .filter((s) => s.kind !== "memory")
    .map((s) => ({ path: s.path, title: s.title, hint: s.for.filter((place) => place !== "any").join(", ") }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

/** What a skill says, without its page's properties. */
export async function skillBody(path: string): Promise<string> {
  const { client } = useWorkspace.getState();
  return client ? splitFrontmatter((await client.read(path)).text).body : "";
}
