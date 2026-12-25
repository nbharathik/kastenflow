// The browser preview's tag changes: properties and options renamed or given
// another type in every note of the tag, and a tag renamed or made one with
// another. It covers the notes, the tag's own file and the collections; the
// core (`tag_props`, `tag_rename`) also follows projects' tables, smart pages,
// boards and links. There is no commit here, so the last change is kept as it
// found the files, for its Undo.

import { dayOf } from "../../../lib/dates";
import type { NoteMeta, PropDef, PropertyChange, PropertyEffect, PropertyReport, TagChangeOps, TagRename, TagView, VaultClient } from "../../../lib/vault/types";
import { titleOf } from "../names";
import { setList } from "./tag-yaml";

type Ops = Pick<VaultClient, "list" | "tagSchemas" | "setTagProperties" | "setTagViews" | "setTags">;

/** What these changes need of the preview's vault. */
interface TagHost extends Ops {
  /** The tags' files by path, to change in place. */
  tagFiles(): Record<string, string>;
  /** The collections' files by path. */
  collectionFiles(): Record<string, string>;
  persist(): void;
  /** Writes a note's values as they are: one that never fitted its property goes along too. */
  writeProps(path: string, values: Record<string, unknown>): Promise<unknown>;
}

/** The notes' texts, for taking a change back. */
interface Texts {
  read(path: string): string | null;
  write(path: string, text: string): void;
}

/** What the tags', the collections' and the changed notes' files say. */
interface Held {
  tags: Record<string, string>;
  collections: Record<string, string>;
  notes: Record<string, string | null>;
}

export function memoryTags(vault: Ops, tagFiles: TagHost["tagFiles"], collectionFiles: TagHost["collectionFiles"], persist: () => void, writeProps: TagHost["writeProps"], texts: Texts): TagChangeOps {
  const host: TagHost = {
    list: () => vault.list(),
    tagSchemas: () => vault.tagSchemas(),
    setTagProperties: (tag, properties) => vault.setTagProperties(tag, properties),
    setTagViews: (tag, views) => vault.setTagViews(tag, views),
    setTags: (path, add, remove) => vault.setTags(path, add, remove),
    tagFiles,
    collectionFiles,
    persist,
    writeProps,
  };
  const hold = (paths: readonly string[]): Held => ({ tags: { ...tagFiles() }, collections: { ...collectionFiles() }, notes: Object.fromEntries(paths.map((path) => [path, texts.read(path)])) });
  const puts = (files: Record<string, string>, held: Record<string, string>) => {
    for (const path of Object.keys(files)) if (!(path in held)) delete files[path];
    Object.assign(files, held);
  };
  let kept: { id: string; before: Held; after: Held } | null = null;
  let made = 0;
  /** Makes a change of the notes that carry the tag, and keeps how it found them. */
  const keeping = async <T extends object>(tag: string, run: () => Promise<T>): Promise<T & { undo: string }> => {
    const paths = (await vault.list()).filter((n) => has(n, clean(tag))).map((n) => n.path);
    const before = hold(paths);
    const done = await run();
    kept = { id: `kept-${++made}`, before, after: hold(paths) };
    return { ...done, undo: kept.id };
  };
  return {
    planTagProperties: async (tag, change) => (await workOut(host, tag, change)).report,
    changeTagProperties: (tag, change) => keeping(tag, () => changeProperties(host, tag, change)),
    planTagRename: (from, to) => planRename(host, from, to),
    renameTag: (from, to) => keeping(from, () => renameTagIn(host, from, to)),
    async undoTagChange(id) {
      if (kept?.id !== id) throw new Error("It can no longer be undone");
      const { before, after } = kept;
      if (JSON.stringify(hold(Object.keys(after.notes))) !== JSON.stringify(after)) throw new Error("Not undone: its files changed since");
      kept = null;
      puts(tagFiles(), before.tags);
      puts(collectionFiles(), before.collections);
      for (const [path, text] of Object.entries(before.notes)) if (text !== null) texts.write(path, text);
      persist();
    },
  };
}

const lower = (s: string) => s.toLowerCase();
const clean = (tag: string) => tag.trim().replace(/^#+/, "").trim();
const has = (note: NoteMeta, tag: string) => note.tags.some((t) => lower(t) === lower(tag));
const listed = (def: PropDef | undefined) => def?.type === "select" || def?.type === "multi_select";

const YES = /^(yes|y|true|done|x|1|on)$/i;
const NO = /^(no|n|false|0|off)$/i;

/** A value as the property's new type holds it; undefined when it cannot. `options` grows by those it needs. */
function turned(value: unknown, def: PropDef, options: string[], fromText: boolean): unknown {
  const parts = Array.isArray(value) ? value.map(String) : def.type === "multi_select" && fromText ? String(value).split(/[,;]/) : [typeof value === "boolean" ? (value ? "Yes" : "No") : String(value)];
  const texts = [...new Set(parts.map((p) => p.trim()).filter(Boolean))];
  const option = (text: string) => {
    const known = options.find((o) => lower(o) === lower(text));
    if (known === undefined) options.push(text);
    return known ?? text;
  };
  switch (def.type) {
    case "multi_select":
      return texts.map(option);
    case "select":
      return texts.length === 1 ? option(texts[0]!) : undefined;
    case "number": {
      const n = Number(texts[0]);
      return texts.length === 1 && Number.isFinite(n) ? n : undefined;
    }
    case "date":
      return texts.length === 1 && dayOf(texts[0]) ? texts[0] : undefined;
    case "checkbox":
      return texts.length !== 1 ? undefined : YES.test(texts[0]!) ? true : NO.test(texts[0]!) ? false : undefined;
    case "url":
      return texts.length === 1 && texts[0]!.includes("://") ? texts[0] : undefined;
    case "relation":
    case "formula":
      return undefined;
    default:
      return texts.join(", ");
  }
}

interface Worked {
  report: PropertyReport;
  writes: { path: string; values: Record<string, unknown> }[];
}

/** What a change of a tag's properties does to each note. */
async function workOut(host: TagHost, tag: string, change: PropertyChange): Promise<Worked> {
  const name = clean(tag);
  const schema = (await host.tagSchemas()).find((s) => lower(s.name) === lower(name)) ?? { name, color: null, properties: [], views: [], path: `tags/${name}.yaml` };
  const notes = (await host.list()).filter((n) => has(n, name));
  const wasOf = new Map((change.renamed ?? []).map((r) => [r.to, r.from]));
  const writes = new Map<string, Record<string, unknown>>();
  const write = (path: string, key: string, value: unknown) => writes.set(path, { ...writes.get(path), [key]: value });
  const properties: PropDef[] = [];
  const effects: PropertyEffect[] = [];
  const blank = (key: string): PropertyEffect => ({ key, was: null, removed: false, typeWas: null, notes: 0, changed: 0, unfit: 0, examples: [], clashes: [], shared: 0, goneOptions: [], addedOptions: [] });
  for (const def of change.properties) {
    const from = wasOf.get(def.key) ?? def.key;
    const old = schema.properties.find((p) => p.key === from);
    const options = [...def.options];
    const effect = { ...blank(def.key), was: from === def.key ? null : from, typeWas: old && old.type !== def.type ? old.type : null };
    const renamed = new Map((change.options ?? []).filter((o) => o.key === def.key).map((o) => [lower(o.from), o.to]));
    const gone = new Map((old && listed(old) && listed(def) ? old.options : []).filter((o) => !renamed.has(lower(o)) && !options.some((p) => lower(p) === lower(o))).map((o) => [lower(o), { name: o, notes: 0 }]));
    for (const note of old ? notes : []) {
      const value = note.props[from];
      if (value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) continue;
      // A template is changed too; it is no row, so it is not counted.
      const one = note.kind === "template" ? 0 : 1;
      effect.notes += one;
      for (const item of Array.isArray(value) ? value : [value]) {
        const counted = gone.get(lower(String(item)));
        if (counted) counted.notes += one;
      }
      let next: unknown = value;
      if (effect.typeWas) {
        const kept = turned(value, def, options, old!.type === "text");
        if (kept === undefined) {
          effect.unfit += one;
          if (one && effect.examples.length < 3) effect.examples.push({ path: note.path, title: titleOf(note), value });
        } else next = kept;
      } else if (renamed.size > 0) {
        const named = (v: unknown) => renamed.get(lower(String(v))) ?? v;
        next = Array.isArray(value) ? value.map(named) : named(value);
      }
      if (effect.was && note.props[def.key] !== undefined && note.props[def.key] !== null) {
        if (one) effect.clashes.push(titleOf(note));
        continue;
      }
      if (effect.was) write(note.path, from, null);
      if (effect.was || JSON.stringify(next) !== JSON.stringify(value)) {
        effect.changed += one;
        write(note.path, def.key, next);
      }
    }
    effect.goneOptions = [...gone.values()];
    effect.addedOptions = options.slice(def.options.length);
    properties.push({ ...def, options });
    if (effect.was || effect.typeWas || renamed.size > 0 || effect.goneOptions.length > 0) effects.push(effect);
  }
  for (const def of schema.properties) {
    if (properties.some((p) => (wasOf.get(p.key) ?? p.key) === def.key)) continue;
    effects.push({ ...blank(def.key), removed: true, notes: notes.filter((n) => n.kind !== "template" && (n.props[def.key] ?? null) !== null).length });
  }
  const names = new Map((change.renamed ?? []).map((r) => [r.from, r.to]));
  const views = schema.views.map((v) => followed(v, names, change.options ?? []) as Record<string, unknown>);
  const report: PropertyReport = {
    notes: notes.filter((n) => n.kind !== "template" && writes.has(n.path)).length,
    properties: effects,
    views: views.filter((v, i) => JSON.stringify(v) !== JSON.stringify(schema.views[i])).length,
    formulas: 0,
    collections: [],
    projects: [],
    smartPages: [],
    schema: { ...schema, properties, views },
    commit: null,
  };
  return { report, writes: [...writes].map(([path, values]) => ({ path, values })) };
}

/** A view with the new names wherever it names a property or an option. */
function followed(view: Record<string, unknown>, names: ReadonlyMap<string, string>, options: readonly { key: string; from: string; to: string }[]): Record<string, unknown> {
  const key = (k: unknown) => (typeof k === "string" ? (names.get(k) ?? k) : k);
  const out: Record<string, unknown> = { ...view };
  for (const field of ["group_by", "date", "start", "end", "color_by"]) if (field in out) out[field] = key(out[field]);
  if (Array.isArray(out.columns)) out.columns = out.columns.map(key);
  for (const field of ["filter", "sort"]) {
    const list = out[field];
    if (Array.isArray(list)) {
      out[field] = list.map((part: Record<string, unknown>) => {
        const named = key(part.key);
        const option = options.find((o) => o.key === named && lower(o.from) === lower(String(part.value ?? "")));
        return { ...part, key: named, ...(option ? { value: option.to } : {}) };
      });
    }
  }
  for (const field of ["widths", "calcs"]) {
    const map = out[field];
    if (map && typeof map === "object" && !Array.isArray(map)) out[field] = Object.fromEntries(Object.entries(map).map(([k, v]) => [names.get(k) ?? k, v]));
  }
  return out;
}

async function changeProperties(host: TagHost, tag: string, change: PropertyChange): Promise<PropertyReport> {
  const { report, writes } = await workOut(host, tag, change);
  let schema = await host.setTagProperties(tag, report.schema.properties);
  if (report.views > 0) schema = await host.setTagViews(tag, report.schema.views as unknown as TagView[]);
  for (const { path, values } of writes) await host.writeProps(path, values);
  return { ...report, schema };
}

/** What a tag's new name does: refused in the core's words where there is nothing to rename or no name to give. */
async function planRename(host: TagHost, from: string, to: string): Promise<TagRename> {
  const [was, now] = [clean(from), clean(to)];
  const notes = await host.list();
  const schemas = await host.tagSchemas();
  const file = (tag: string) => schemas.find((s) => lower(s.name) === lower(tag)) ?? null;
  const carrying = notes.filter((n) => has(n, was));
  if (["task", "skill", "capture"].includes(lower(was)) && lower(was) !== lower(now)) throw new Error(`#${was} belongs to the app and keeps its name`);
  if (carrying.length === 0 && !file(was)) throw new Error(`No page has the tag #${was}`);
  if (!now || /[\s#,[\]{}"']/.test(now)) throw new Error(`“${now}” cannot be a tag: use letters, digits, - and _`);
  if (was === now) throw new Error(`The tag is called #${now} already`);
  const merging = lower(was) !== lower(now) && (file(now) !== null || notes.some((n) => has(n, now)));
  const [mine, theirs] = [file(was), merging ? file(now) : null];
  const known = new Map((theirs?.properties ?? []).map((p) => [p.key, p.type]));
  return {
    from: was,
    to: now,
    merging,
    notes: carrying.filter((n) => n.kind !== "template").length,
    templates: carrying.filter((n) => n.kind === "template").length,
    pages: 0,
    boards: [],
    collections: Object.entries(host.collectionFiles())
      .filter(([, text]) => queryNames(text, was))
      .map(([path, text]) => collectionName(path, text)),
    projects: [],
    smartPages: [],
    automations: [],
    database: mine ? (theirs?.path ?? mine.path) : null,
    properties: theirs ? (mine?.properties ?? []).filter((p) => !known.has(p.key)).map((p) => p.key) : [],
    views: theirs ? (mine?.views ?? []).map((v) => String(v.name)) : [],
    differs: theirs ? (mine?.properties ?? []).filter((p) => known.has(p.key) && known.get(p.key) !== p.type).map((p) => p.key) : [],
    commit: null,
  };
}

const asked = (tag: string) => new RegExp(`(^|[\\s"'(-])(#|tag:)${tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w/-])`, "gi");
const collectionName = (path: string, text: string) => /^name:\s*(.+?)\s*$/m.exec(text)?.[1] ?? path;
const queryNames = (text: string, tag: string) => asked(tag).test(text);

async function renameTagIn(host: TagHost, from: string, to: string): Promise<TagRename> {
  const plan = await planRename(host, from, to);
  const schemas = await host.tagSchemas();
  const mine = schemas.find((s) => lower(s.name) === lower(plan.from));
  const files = host.tagFiles();
  if (mine && plan.merging) {
    const theirs = schemas.find((s) => lower(s.name) === lower(plan.to));
    const known = new Set((theirs?.properties ?? []).map((p) => p.key));
    const taken = new Set((theirs?.views ?? []).map((v) => lower(String(v.name))));
    const fresh = (name: string) => {
      let named = name;
      for (let n = 2; taken.has(lower(named)); n++) named = `${name} ${n}`;
      taken.add(lower(named));
      return named;
    };
    await host.setTagProperties(plan.to, [...(theirs?.properties ?? []), ...mine.properties.filter((p) => !known.has(p.key))]);
    const into = (await host.tagSchemas()).find((s) => lower(s.name) === lower(plan.to))!;
    files[into.path] = setList(files[into.path]!, "views", [...into.views, ...mine.views.map((v) => ({ ...v, name: fresh(String(v.name)) }))]);
    delete files[mine.path];
  } else if (mine) {
    files[mine.path] = files[mine.path]!.replace(/^name:.*$/m, `name: ${plan.to}`);
  }
  const collections = host.collectionFiles();
  for (const [path, text] of Object.entries(collections)) collections[path] = text.replace(asked(plan.from), (_, before: string, word: string) => `${before}${word}${plan.to}`);
  host.persist();
  for (const note of (await host.list()).filter((n) => has(n, plan.from))) await host.setTags(note.path, [plan.to], [plan.from]);
  return plan;
}
