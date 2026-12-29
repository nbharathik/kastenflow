// A skill as a SKILL.md file, the form other assistants read: a name, a
// description that says when to use it, and the text.

import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { useWorkspace } from "../workspace/store";
import type { Skill } from "./model";

/** The name a skill has as a file: small letters, digits and dashes, at most 64. */
export function skillSlug(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 64)
    .replace(/^-+|-+$/g, "");
  return slug || "skill";
}

/** The whole file. The description is written as a JSON string, which YAML reads as it stands, whatever is in it. */
export function skillFile(skill: Pick<Skill, "title" | "about">, body: string): string {
  const description = (skill.about || skill.title).replace(/\s+/g, " ").slice(0, 1024);
  return `---\nname: ${skillSlug(skill.title)}\ndescription: ${JSON.stringify(description)}\n---\n\n# ${skill.title}\n\n${body.trim()}\n`;
}

/** Hands the skill to the person as a file; says where it went. */
export async function saveSkillFile(skill: Skill): Promise<void> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return;
  try {
    const note = await client.read(skill.path);
    const text = skillFile(skill, splitFrontmatter(note.text).body);
    const where = await client.saveDownload("SKILL.md", new TextEncoder().encode(text), "text/markdown");
    toast(`Saved “${skill.title}” as ${where}`);
  } catch (err) {
    toast(`Could not save “${skill.title}” as a file: ${err instanceof Error ? err.message : String(err)}`, { failed: true, again: () => saveSkillFile(skill) });
  }
}
