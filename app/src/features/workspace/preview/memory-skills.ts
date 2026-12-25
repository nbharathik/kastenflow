// The browser preview's "Set up Skills": the steps the core takes (the Skills project, the #skill tag database and
// three starter pages), run on the preview's notes. Safe to run again: it only adds what is missing. Inside the
// app the core does this (kasten-core skills_setup.rs); keep the two in step.

import type { SkillChoice, SkillDraft, SkillsSetup } from "../../../lib/vault/project-types";
import type { PropDef, TagSchema, TagView } from "../../../lib/vault/tag-types";
import type { NewNote, NoteFile, NoteMeta } from "../../../lib/vault/types";

const TAG = "skill";
const PROJECT = "Skills";

const wanted = (): PropDef[] => [
  { key: "Kind", type: "select", options: ["skill", "style", "memory"] },
  { key: "For", type: "multi_select", options: ["pages", "slides", "boards", "diagrams", "any"] },
  { key: "Status", type: "select", options: ["active", "draft"] },
  { key: "When to use", type: "text", options: [] },
  { key: "Example", type: "text", options: [] },
];

const TABLE: TagView = { name: "All skills", type: "table", sort: [{ key: "Kind", dir: "asc" }] };

const STARTERS = [
  { title: "How I write", kind: "skill", for: "pages", body: "Edit this page to say how you want pages written.\nWrite in short, plain sentences, in the words I would use.\nLead with the point, then the reason. Skip filler and hedging.\nUse a list for steps and a table to compare things.\nKeep one idea in each paragraph and link related pages with [[Title]].\n" },
  { title: "Slide style", kind: "style", for: "slides", body: "Edit this page to say how you want slides to look.\nOne idea on each slide, with a title that says the point.\nNo more than six short lines of text; move the detail to the notes.\nOne accent colour, plenty of space, and large pictures.\nKeep the same layout for the same kind of content.\n" },
  { title: "About me", kind: "memory", for: "any", body: "Edit this page to tell an assistant what to remember about you.\nWho I am and what I work on.\nWho I write for and what they already know.\nAnything to always do, and anything to never do.\n" },
] as const;

/** What the preview's notes and tag files offer to this. */
export interface SkillsHost {
  list(): Promise<NoteMeta[]>;
  create(note: NewNote): Promise<NoteFile>;
  tagSchemas(): Promise<TagSchema[]>;
  setTagProperties(tag: string, properties: PropDef[]): Promise<TagSchema>;
  setTagViews(tag: string, views: TagView[]): Promise<TagSchema>;
  setTags(path: string, add: string[], remove: string[]): Promise<NoteFile>;
  updateProps(path: string, props: Record<string, unknown>): Promise<NoteFile>;
}

/** The #skill database, made or completed. */
async function ensureDatabase(host: SkillsHost, written: string[]): Promise<void> {
  const schema = (await host.tagSchemas()).find((s) => s.name.toLowerCase() === TAG);
  if (!schema) {
    written.push((await host.setTagProperties(TAG, wanted())).path);
    await host.setTagViews(TAG, [TABLE]);
  } else {
    const missing = wanted().filter((w) => !schema.properties.some((p) => p.key === w.key));
    if (missing.length) written.push((await host.setTagProperties(TAG, [...schema.properties, ...missing])).path);
    if (!schema.views.length) written.push((await host.setTagViews(TAG, [TABLE])).path);
  }
}

/** The Skills project and the database, without any page in them. */
async function prepare(host: SkillsHost, day: string): Promise<SkillsSetup> {
  const written: string[] = [];
  const notes = await host.list();
  let project = notes.find((n) => n.kind === "project" && n.title.toLowerCase() === PROJECT.toLowerCase())?.path;
  if (!project) {
    project = (await host.create({ kind: "project", title: PROJECT, date: day, template: null })).meta.path;
    written.push(project);
  }
  const folder = /^projects\/([^/]+)\//.exec(project)?.[1] ?? "";

  await ensureDatabase(host, written);
  return { project, folder, written };
}

export async function setUpSkills(host: SkillsHost, day: string): Promise<SkillsSetup> {
  const notes = await host.list();
  const { project, folder, written } = await prepare(host, day);
  const have = notes.filter((n) => n.tags.some((t) => t.toLowerCase() === TAG)).map((n) => n.title.toLowerCase());
  for (const starter of STARTERS) {
    if (have.includes(starter.title.toLowerCase())) continue;
    const made = await host.create({ kind: "page", title: starter.title, date: day, project: folder, template: null, tags: [TAG], props: { Kind: starter.kind, For: [starter.for], Status: "active" }, body: starter.body });
    written.push(made.meta.path);
  }
  return { project, folder, written: [...new Set(written)] };
}

const isSkill = (note: NoteMeta) => note.tags.some((t) => t.toLowerCase() === TAG);

/** A new skill, as the core's add_skill makes it. */
export async function addSkill(host: SkillsHost, skill: SkillDraft, day: string): Promise<NoteFile> {
  const title = skill.title.trim();
  if (!title || !skill.body.trim()) throw new Error(title ? "A skill needs some text: say what to do, in a few plain lines" : "A skill needs a name");
  if ((await host.list()).some((n) => isSkill(n) && n.title.toLowerCase() === title.toLowerCase())) throw new Error(`There is a skill called “${title}” already. Give this one another name`);
  const { folder } = await prepare(host, day);
  const when = skill.when?.trim();
  const props = { Kind: skill.kind, For: skill.for.length ? skill.for : ["any"], Status: skill.status ?? "active", ...(when ? { "When to use": when } : {}) };
  return host.create({ kind: "page", title, date: day, project: folder, template: null, tags: [TAG], props, body: `${skill.body.trim()}\n` });
}

/** A page used as a skill where it is, as the core's use_as_skill does. */
export async function useAsSkill(host: SkillsHost, path: string, choice: SkillChoice): Promise<NoteFile> {
  await ensureDatabase(host, []);
  await host.setTags(path, [TAG], []);
  const when = choice.when?.trim();
  return host.updateProps(path, { Kind: choice.kind, For: choice.for.length ? choice.for : ["any"], Status: "active", ...(when ? { "When to use": when } : {}) });
}
