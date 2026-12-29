// A page as a skill, for what is there from the start (a page's menu, the
// palette, the page itself). Tiny on purpose: the rest loads when it is used.

import type { NoteMeta } from "../../lib/vault/types";

export const hasSkillTag = (note: Pick<NoteMeta, "tags">): boolean => note.tags.some((tag) => tag.toLowerCase() === "skill");

/** Has the assistant follow `note`, or no longer. */
export const toggleSkill = (note: NoteMeta): void => void import("./changes").then((m): Promise<unknown> => (hasSkillTag(note) ? m.stopSkills([note.path]) : m.usePageAsSkill(note)));

/** Opens the Skills view with the form for a new one, or the ready ones. */
export const newSkill = (what: "write" | "ready" = "write"): void => void import("./request").then((m) => m.goAndAsk({ what }));
