// The browser preview's whole vault: MemoryNotes' note ops plus a light
// history (each change kept as a version per note), capture, to-dos,
// mentions, settings and a simple check. Inside the app the core does all
// of this with git and SQLite.

import { nameLine } from "./name-line";
import { isoDay } from "../../../lib/dates";
import { browserDownload } from "../../../lib/download";
import type { CheckedPlan, PlanApplied, PlanSource } from "../../../lib/vault/plan-types";
import type { SkillChoice, SkillDraft, SkillsSetup } from "../../../lib/vault/project-types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { setFrontmatterKey, yamlList } from "../../pages/page/page-meta";
import type {
  AgentMode,
  AgentsNow,
  Backlink,
  BatchChange,
  BatchRun,
  DayMention,
  BackupStatus,
  ChangedFile,
  CommitInfo,
  FindSpec,
  FormulaFill,
  FormulaIssue,
  GraphScope,
  ImportOptions,
  ImportProgress,
  ImportSummary,
  Imported,
  NewNote,
  NoteFile,
  NoteMatches,
  Placed,
  NoteStats,
  PageBlocks,
  PageChange,
  PropDef,
  RelatedNote,
  ReplaceRequest,
  ReplaceScope,
  Replaced,
  TagSchema,
  TagView,
  TaskRow,
  TasksChanged,
  TodoChange,
  Undone,
  VaultClient,
  VaultConfig,
  VaultGraph,
  ProjectBack,
  VaultRestore,
  VaultStatus,
  WideReplace,
  VerifyReport,
} from "../../../lib/vault/types";
import { agentsIn } from "./agents-at-work";
import { splitCapture } from "./capture-split";
import { dayMentionsIn } from "./day-mentions";
import { dueAt } from "../../../lib/due";
import { tasksIn } from "../tasks";
import { deckHead } from "./memory-decks";
import { filesOf, graphIn, linkRowsOf } from "./memory-graph";
import { MemoryHidden } from "./memory-hidden";
import { findAmong, findUnderIn, planAmong, planReplace } from "./memory-replace";
import { addSkill, setUpSkills, useAsSkill } from "./memory-skills";
import { memoryTags } from "./memory-tags";
import { appendUnder, parseSchema, propsBlock, replaceSection } from "./memory-extras";
import { Directory, placeOf } from "../links";
import { linkingByNote } from "./keep-links";
import { eolOf } from "./memory-notes";
import { checkProps, relationIds, relationKeys } from "./props-check";
import { changeTasksIn } from "./memory-tasks";
import { similarNotes } from "./similar";
import { isShown, withUnshown } from "../../../lib/vault/unshown-views";
import { checkProperties, checkViews, setList, tagFile, withTheirKeys } from "./tag-yaml";
import { newestFirst, newId, readableLine, slugify, stamps, wikiLinks } from "./vault-text";

export { metaFor, type PreviewStorage } from "./memory-notes";

const DEFAULT_CONFIG: VaultConfig = {
  name: "Browser preview",
  git: { remote: null, push_delay_seconds: 120, push_interval_minutes: 60 },
  guardrails: { max_removed_fraction: 0.4, max_notes_per_session_10min: 25, max_trash_per_session: 5, max_board_nodes_removed: 10, max_slides_removed: 3, max_write_bytes: 204800, max_asset_bytes: 10485760, max_assets_per_session_10min: 30, max_asset_bytes_per_session_10min: 52428800 },
  ai: { providers: [] },
};

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/** The first day a task names (dates.rs `due_date`): a day that exists. */
export function dueDate(text: string): string | null {
  return dueAt(text)?.day ?? null;
}

const PREVIEW_BATCH = "Making many changes as one needs the desktop app; the browser preview changes one page at a time.";

const PREVIEW_IMPORT = "Importing reads a folder on your computer, so it needs the desktop app. The browser preview keeps its notes in the browser.";

export class MemoryVault extends MemoryHidden implements VaultClient {
  /** Each note's to-dos, with the text they were read from. */
  private taskCache = new Map<string, { text: string; found: Omit<TaskRow, "path" | "title" | "icon">[] }>();

  async history(path: string | null, limit = 100): Promise<CommitInfo[]> {
    const entries = Object.entries(this.data.versions ?? {})
      .filter(([p]) => path === null || p === path || p.startsWith(`${path}/`))
      .flatMap(([, list]) => [...list].reverse());
    return entries
      .sort(newestFirst)
      .slice(0, limit)
      .map((v) => ({
        id: v.id,
        summary: v.summary,
        message: v.summary,
        author: v.client ? `agent:${v.client}` : "You",
        time: v.time,
        agent: Boolean(v.client),
        session: v.session ?? null,
        op: v.client ? v.summary.slice(0, v.summary.indexOf(":")) || null : null,
        approvedBy: null,
        undoes: v.undoes ?? null,
        label: v.label ?? null,
      }));
  }

  async version(rev: string, path: string): Promise<string | null> {
    return this.data.versions?.[path]?.find((v) => v.id === rev)?.text ?? null;
  }

  async restoreVersion(path: string, rev: string): Promise<NoteFile> {
    const text = await this.version(rev, path);
    if (text === null) throw new Error("That version is not in the preview's history");
    this.verb = "restore";
    try {
      return this.put(path, text);
    } finally {
      this.verb = null;
    }
  }

  /** The name is kept with the version it is for, the newest without `rev`; in the core it is an entry of its own. */
  async nameVersion(path: string, label: string, rev?: string): Promise<string> {
    const name = label.split(/\s+/).filter(Boolean).join(" ").slice(0, 120).trim();
    if (!name) throw new Error("A version needs a name");
    const list = this.data.versions?.[path] ?? [];
    const version = rev === undefined ? list.at(-1) : list.find((v) => v.id === rev);
    if (!version) throw new Error("That version is not in the preview's history");
    version.label = name;
    this.persist();
    return version.id;
  }

  async commitEdits(): Promise<string | null> {
    return null;
  }

  async status(): Promise<VaultStatus> {
    const backup: BackupStatus = { state: "off", lastPush: null, failures: 0, lastError: null };
    return { name: (await this.getConfig()).name, root: "This browser", history: true, remote: null, backup, pending: 0 };
  }

  async startHistory(): Promise<void> {}

  // Importing reads a folder on the computer, which a browser page cannot.
  async planImport(_source: string, _options: ImportOptions): Promise<ImportSummary> {
    throw new Error(PREVIEW_IMPORT);
  }

  async importNotes(_source: string, _options: ImportOptions): Promise<Imported> {
    throw new Error(PREVIEW_IMPORT);
  }

  async cancelImport(): Promise<void> {}

  onImportProgress(_heard: (progress: ImportProgress) => void): () => void {
    return () => {};
  }

  async restoreVault(_rev: string): Promise<VaultRestore> {
    throw new Error("Restoring the whole vault needs the desktop app; restore one page from its History tab");
  }

  async projectBack(_project: string, _until: number): Promise<ProjectBack> {
    throw new Error("Taking a project back to a day needs the desktop app; restore one page from its History tab");
  }

  async restoreProjectTo(_project: string, _until: number): Promise<VaultRestore> {
    throw new Error("Taking a project back to a day needs the desktop app");
  }

  /** The vault before the last plan was applied, for its one Undo, and the vault as the plan left it. */
  private lastPlan: { commit: string; before: string; after: string } | null = null;

  async checkPlan(_proposal: string): Promise<CheckedPlan> {
    const { busiestProject, planFor } = await import("./memory-plans");
    return planFor(this, await busiestProject(this), true);
  }

  async tidyProject(project: string): Promise<CheckedPlan> {
    return (await import("./memory-plans")).planFor(this, project, false);
  }

  async applyPlan(source: PlanSource, ticked: string[]): Promise<PlanApplied> {
    const { applyTo } = await import("./memory-plans");
    const { plan } = "plan" in source ? source : await this.checkPlan(source.proposal);
    const before = JSON.stringify(this.data);
    try {
      const done = await applyTo(this, plan, ticked);
      if (done.made.length === 0) return { ...done, commit: null };
      const commit = newId(this.now());
      this.lastPlan = { commit, before, after: JSON.stringify(this.data.files) };
      return { ...done, commit };
    } catch (err) {
      // All of it or none.
      this.data = JSON.parse(before);
      this.persist();
      throw err;
    }
  }

  /** Besides a plan and a page put inside another, only a version put back can be taken back here, to exactly what the page said before it: other changes can touch more than one file. */
  async undoCommit(commit: string): Promise<Undone> {
    const step = this.stepBack(commit);
    if (step) return step;
    if (this.lastPlan?.commit === commit) {
      if (JSON.stringify(this.data.files) !== this.lastPlan.after) throw new Error("A page changed since, so the plan was not taken back");
      this.data = JSON.parse(this.lastPlan.before);
      this.lastPlan = null;
      this.persist();
      return { reverted: [commit], conflict: null };
    }
    if (this.undoDecision(commit)) return { reverted: [commit], conflict: null };
    const [path, list] = Object.entries(this.data.versions ?? {}).find(([, versions]) => versions.some((v) => v.id === commit)) ?? ["", []];
    const at = list.findIndex((v) => v.id === commit);
    const [before, version] = [list[at - 1]?.text, list[at]];
    if (!(version?.summary.startsWith("restore:") || version?.session) || typeof before !== "string") throw new Error("Undoing one change needs the desktop app; undo a chat or an agent's changes from History");
    if (this.data.files[path]?.text !== version.text) return { reverted: [], conflict: { commit, summary: version.summary, path, detail: "It was edited after this change" } };
    this.verb = "undo";
    try {
      this.put(path, before);
    } finally {
      this.verb = null;
    }
    Object.assign(this.data.versions![path]!.at(-1)!, { summary: `undo: ${version.summary}`, undoes: commit });
    this.persist();
    return { reverted: [commit], conflict: null };
  }

  async changeTasks(todos: TodoChange[], pages: PageChange[]): Promise<TasksChanged> {
    return changeTasksIn(this, todos, pages, isoDay(new Date(this.now())));
  }

  // A batch is one commit that one Undo takes back, which the preview's per-page versions are not.
  async runBatch(_changes: BatchChange[], _reason?: string): Promise<BatchRun> {
    throw new Error(PREVIEW_BATCH);
  }

  async pageBlocks(_path: string): Promise<PageBlocks> {
    throw new Error(PREVIEW_BATCH);
  }

  async newTagFile(_tag: string): Promise<string> {
    throw new Error(PREVIEW_BATCH);
  }

  async findUnder(root: string, spec: FindSpec, maxNotes = 200): Promise<NoteMatches[]> {
    return findUnderIn(await this.list(), (path) => this.get(path), root, spec, maxNotes);
  }

  /** Each page is written as its own version; there is no one commit to undo (`commit` is null). */
  async replaceUnder(request: ReplaceRequest): Promise<Replaced> {
    return this.writtenOut(planReplace(await this.list(), (path) => this.get(path), request));
  }

  async findWithin(scope: ReplaceScope, spec: FindSpec, maxNotes = 200): Promise<NoteMatches[]> {
    return findAmong(await this.scoped(scope), (path) => this.get(path), spec, maxNotes);
  }

  async replaceWithin(request: WideReplace): Promise<Replaced> {
    const paths = await this.scoped(request.scope);
    return this.writtenOut(planAmong(() => paths, (path) => this.get(path), request, "in that place"));
  }

  /** The notes a project, a list of pages or the vault holds, templates aside. */
  private async scoped(scope: ReplaceScope): Promise<string[]> {
    const notes = (await this.list()).filter((n) => n.kind !== "template");
    if (scope.kind === "vault") return notes.map((n) => n.path);
    if (scope.kind === "project") return notes.filter((n) => n.path.startsWith(`projects/${scope.slug}/`)).map((n) => n.path);
    const among = new Set(scope.paths);
    return notes.filter((n) => among.has(n.path)).map((n) => n.path);
  }

  private writtenOut(edits: { path: string; text: string; count: number }[]): Replaced {
    for (const edit of edits) this.put(edit.path, edit.text);
    return { commit: null, notes: edits.map((e): [string, number] => [e.path, e.count]), total: edits.reduce((sum, e) => sum + e.count, 0) };
  }

  async graph(scope: GraphScope): Promise<VaultGraph> {
    const notes = await this.list();
    return graphIn(notes, linkRowsOf(notes, (path) => this.data.files[path]?.text ?? ""), filesOf(this.data.boards, this.data.decks), scope);
  }

  async pushNow(): Promise<BackupStatus> {
    throw new Error("The browser preview has no backup remote; run the desktop app for that");
  }

  async convert(path: string, kind: "card" | "page"): Promise<Placed> {
    const note = this.get(path);
    if (!["card", "page"].includes(note.meta.kind)) throw new Error(`A ${note.meta.kind} cannot become a ${kind}`);
    if (note.meta.kind === kind) return { ...note, moves: [], relinked: [] };
    const { prefix, body } = splitFrontmatter(note.text);
    const eol = eolOf(note.text);
    this.put(path, setFrontmatterKey(setFrontmatterKey(prefix, "type", kind, eol), "updated", stamps(this.now()).stamp, eol) + body);
    return this.move(path, note.meta.project);
  }

  async getConfig(): Promise<VaultConfig> {
    return structuredClone(this.data.config ?? DEFAULT_CONFIG);
  }

  async setConfig(config: VaultConfig): Promise<void> {
    this.data.config = structuredClone(config);
    this.persist();
  }

  async capture(markdown: string, tags: string[], project?: string | null): Promise<NoteFile> {
    if (project && !(await this.list()).some((n) => n.kind === "project" && n.project === project)) throw new Error(`No project called ${project}`);
    const split = splitCapture(markdown);
    const title = split.title.replace(/[[\]|]/g, "").trim() || "Quick note";
    const card = await this.create({ kind: "card", title, date: isoDay(new Date(this.now())), project: project ?? null });
    const { prefix } = splitFrontmatter(card.text);
    const all = [...card.meta.tags];
    for (const tag of tags.map((t) => t.trim().replace(/^#/, "")).filter(Boolean)) if (!all.some((a) => a.toLowerCase() === tag.toLowerCase())) all.push(tag);
    const eol = eolOf(card.text);
    const withTags = all.length ? setFrontmatterKey(prefix, "tags", yamlList(all), eol, true) : prefix;
    return this.put(card.meta.path, withTags + split.body.replace(/\n/g, eol));
  }

  async mentions(title: string, path: string): Promise<Backlink[]> {
    const wanted = title.trim().toLowerCase();
    if (!wanted) return [];
    const out: Backlink[] = [];
    for (const meta of await this.list()) {
      if (meta.kind === "template" || meta.path === path || this.linksOf(meta.path).has(wanted)) continue;
      const body = splitFrontmatter(this.data.files[meta.path]!.text).body;
      const line = body.split(/\r?\n/).find((l) => l.toLowerCase().includes(wanted));
      if (line !== undefined) out.push({ path: meta.path, title: meta.title, icon: meta.icon, snippet: line.trim().slice(0, 200) });
    }
    return out;
  }

  async dayMentions(from: string, to: string): Promise<DayMention[]> {
    return dayMentionsIn(await this.list(), (path) => this.data.files[path]?.text ?? "", from, to);
  }

  async related(path: string, limit = 8): Promise<RelatedNote[]> {
    const docs = (await this.list()).map((meta) => ({
      path: meta.path,
      title: meta.title,
      icon: meta.icon,
      kind: meta.kind,
      body: splitFrontmatter(this.data.files[meta.path]!.text).body,
      links: this.linksOf(meta.path),
    }));
    return similarNotes(docs, path, limit);
  }

  async tasks(): Promise<TaskRow[]> {
    const out: TaskRow[] = [];
    const notes = (await this.list()).filter((n) => n.kind !== "template").sort((a, b) => b.modified - a.modified);
    // Each note's to-dos are read again only when its text changed, as the
    // core's index does, so a save does not re-read the whole vault.
    const known = this.taskCache;
    this.taskCache = new Map();
    for (const meta of notes) {
      const text = this.data.files[meta.path]!.text;
      const cached = known.get(meta.path);
      const found = cached?.text === text ? cached.found : tasksIn(splitFrontmatter(text).body).map((task) => ({ line: task.line, done: task.done, text: readableLine(task.text), due: dueDate(task.text), at: dueAt(task.text)?.at ?? null }));
      this.taskCache.set(meta.path, { text, found });
      for (const task of found) out.push({ path: meta.path, title: meta.title, icon: meta.icon, ...task });
    }
    return out;
  }

  async noteTasks(path: string): Promise<{ note: NoteFile; tasks: TaskRow[] }> {
    return { note: await this.read(path), tasks: (await this.tasks()).filter((t) => t.path === path) };
  }

  async verify(): Promise<VerifyReport> {
    const notes = await this.list();
    const problems: VerifyReport["problems"] = [];
    const ids = new Map<string, string>();
    const titles = new Set(notes.map((n) => n.title.toLowerCase()));
    const dir = new Directory(notes);
    for (const meta of notes) {
      if (meta.kind === "template") continue;
      if (meta.id && ids.has(meta.id)) problems.push({ kind: "duplicate-id", path: meta.path, detail: `Same id as ${ids.get(meta.id)}` });
      else if (meta.id) ids.set(meta.id, meta.path);
      for (const target of wikiLinks(splitFrontmatter(this.data.files[meta.path]!.text).body)) {
        if (isDay(target)) continue;
        // A diagram is kept elsewhere (memory-diagrams.ts); a whiteboard or a tag's database shown in the page is a file.
        if (/\.drawio$/i.test(target)) continue;
        if (/\.(canvas|yaml)$/.test(target)) {
          if (this.data.boards?.[target] === undefined && this.data.tags?.[target] === undefined) problems.push({ kind: "unresolved-link", path: meta.path, detail: `[[${target}]] points to no file` });
          continue;
        }
        const found = dir.resolve(target, placeOf(meta));
        if (found && "choices" in found) {
          const among = found.choices.map((n) => n.path).join(", ");
          problems.push({ kind: "ambiguous-link", path: meta.path, detail: `[[${target}]] could be any of ${among}; name one by path` });
        } else if (!found && !titles.has(target.toLowerCase())) problems.push({ kind: "unresolved-link", path: meta.path, detail: `[[${target}]] points to no note` });
      }
    }
    const decks = Object.keys(this.data.decks ?? {});
    for (const path of decks) {
      try {
        deckHead(this.data.decks![path]!);
      } catch (err) {
        problems.push({ kind: "deck", path, detail: err instanceof Error ? err.message : String(err) });
      }
    }
    return { notes: notes.length, boards: 0, decks: decks.length, gitObjects: 0, problems };
  }

  async noteStats(): Promise<NoteStats[]> {
    const notes = (await this.list()).filter((n) => n.kind !== "template");
    const bodyOf = (path: string) => splitFrontmatter(this.data.files[path]!.text).body;
    const outgoing = new Map(notes.map((n) => [n.path, wikiLinks(bodyOf(n.path)).length]));
    const linking = linkingByNote(notes, bodyOf);
    const onBoards = this.boardCounts();
    return notes.map((n) => ({
      path: n.path,
      backlinks: linking.get(n.path)?.size ?? 0,
      links: outgoing.get(n.path) ?? 0,
      boards: onBoards.get(n.path) ?? 0,
    }));
  }

  async tagSchemas(): Promise<TagSchema[]> {
    return Object.entries(this.data.tags ?? {}).map(([path, yaml]) => parseSchema(path, yaml));
  }

  async setTagViews(tag: string, views: TagView[]): Promise<TagSchema> {
    const name = tag.trim().replace(/^#+/, "").trim();
    const known = (await this.tagSchemas()).find((s) => s.name.toLowerCase() === name.toLowerCase());
    const stored = known?.views ?? [];
    checkViews(name, views.filter((view) => isShown(view) || !stored.some((v) => JSON.stringify(v) === JSON.stringify(view))), known?.properties ?? []);
    return this.setTagList(name, "views", withUnshown<Record<string, unknown>>(views, stored));
  }

  async setTagProperties(tag: string, properties: PropDef[]): Promise<TagSchema> {
    const name = tag.trim().replace(/^#+/, "").trim();
    checkProperties(name, properties);
    return this.setTagList(name, "properties", (yaml) => withTheirKeys(yaml, properties));
  }

  private readonly tagHost = memoryTags(this, () => (this.data.tags ??= {}), () => this.data.views ?? {}, () => this.persist(), (path, values) => this.putProps(path, values), { read: (path) => this.data.files[path]?.text ?? null, write: (path, text) => void this.put(path, text) });
  planTagProperties = this.tagHost.planTagProperties;
  changeTagProperties = this.tagHost.changeTagProperties;
  planTagRename = this.tagHost.planTagRename;
  renameTag = this.tagHost.renameTag;
  undoTagChange = this.tagHost.undoTagChange;

  /** The browser preview has no formula engine: cells stay empty. */
  async tagFormulas(_tag: string, _today: string): Promise<FormulaFill> {
    return { values: {}, problems: {} };
  }

  async checkFormula(_formula: string, _key: string, _properties: PropDef[]): Promise<FormulaIssue | null> {
    return null;
  }

  /** One list in the tag's file replaced, found by the name inside it. */
  private setTagList(name: string, key: string, items: readonly unknown[] | ((yaml: string) => readonly unknown[])): TagSchema {
    const slug = slugify(name);
    if (!slug) throw new Error(`Not a tag name: “${name}”`);
    const files = (this.data.tags ??= {});
    const found = Object.entries(files).find(([path, yaml]) => parseSchema(path, yaml).name.toLowerCase() === name.toLowerCase());
    const path = found?.[0] ?? `tags/${slug}.yaml`;
    const before = found?.[1] ?? tagFile(name);
    const yaml = setList(before, key, typeof items === "function" ? items(before) : items);
    const schema = parseSchema(path, yaml);
    files[path] = yaml;
    this.persist();
    return schema;
  }

  async updateProps(path: string, changes: Record<string, unknown>): Promise<NoteFile> {
    const schemas = await this.tagSchemas();
    const { tags } = this.get(path).meta;
    const props = checkProps(schemas, tags, changes);
    const notes = await this.list();
    for (const key of relationKeys(schemas, tags)) {
      const items = props[key];
      if (Array.isArray(items)) props[key] = relationIds(items as string[], notes, (p) => this.parentId(p));
    }
    return this.putProps(path, props);
  }

  /** Writes values as they are; `updateProps` holds them to the tags' schemas first. */
  private async putProps(path: string, props: Record<string, unknown>): Promise<NoteFile> {
    // Read after: a note given an id may be this one.
    const current = this.get(path);
    const eol = eolOf(current.text);
    const merged: Record<string, unknown> = { ...current.meta.props };
    for (const [key, value] of Object.entries(props)) {
      if (value === null) delete merged[key];
      else merged[key] = value;
    }
    const { prefix, body } = splitFrontmatter(current.text);
    // A block mapping: `props:`, then one indented line per property.
    const block = propsBlock(merged, eol);
    const text = setFrontmatterKey(prefix, "props", block === null ? null : "\u0000", eol, true).replace("props: \u0000", `props:${block}`);
    return this.put(path, text + body);
  }

  async setTags(path: string, add: string[], remove: string[]): Promise<NoteFile> {
    const current = this.get(path);
    const clean = (t: string) => t.trim().replace(/^#/, "").trim();
    const gone = remove.map(clean).map((t) => t.toLowerCase());
    const tags = current.meta.tags.filter((t) => !gone.includes(t.toLowerCase()));
    for (const tag of add.map(clean).filter(Boolean)) if (!tags.some((t) => t.toLowerCase() === tag.toLowerCase())) tags.push(tag);
    const { prefix, body } = splitFrontmatter(current.text);
    return this.put(path, setFrontmatterKey(prefix, "tags", tags.length ? yamlList(tags) : null, eolOf(current.text), true) + body);
  }

  /** The Skills project, the #skill database and three starter pages (what the core's setup_skills does). */
  setupSkills(): Promise<SkillsSetup> {
    return setUpSkills(this, isoDay(new Date(this.now())));
  }

  addSkill(skill: SkillDraft): Promise<NoteFile> {
    return addSkill(this, skill, isoDay(new Date(this.now())));
  }

  useAsSkill(path: string, choice: SkillChoice): Promise<NoteFile> {
    return useAsSkill(this, path, choice);
  }

  async saveDownload(name: string, bytes: Uint8Array, type: string): Promise<string> {
    await browserDownload({ name, bytes, type });
    return name;
  }

  async replaceSection(path: string, heading: string, markdown: string): Promise<NoteFile> {
    const current = this.get(path);
    const { prefix, body } = splitFrontmatter(current.text);
    return this.put(path, prefix + replaceSection(body, heading, markdown));
  }

  async nameBlock(path: string, base: string, line: number): Promise<{ name: string; note: NoteFile }> {
    const current = this.get(path);
    if (current.hash !== base) throw new Error("This page changed since you read it, so nothing was changed");
    const { prefix, body } = splitFrontmatter(current.text);
    const named = nameLine(body, line);
    return { name: named.name, note: named.body === body ? current : await this.put(path, prefix + named.body) };
  }

  async append(path: string, markdown: string, heading?: string | null): Promise<NoteFile> {
    const current = this.get(path);
    const { prefix, body } = splitFrontmatter(current.text);
    return this.put(path, prefix + appendUnder(body, markdown, heading ?? null));
  }

  override async create(note: NewNote): Promise<NoteFile> {
    const { tags, props, body, ...base } = note;
    const wanted = props && Object.keys(props).length ? props : null;
    // Checked before anything is made, as the core does.
    if (wanted) {
      const template = base.template ? this.data.files[this.templateFile(base.template)] : undefined;
      const from = template ? splitFrontmatter(template.text).prefix : "";
      const templateTags = /^tags:\s*\[(.*)\]\s*$/m.exec(from)?.[1]?.split(",").map((t) => t.trim()).filter(Boolean) ?? [];
      checkProps(await this.tagSchemas(), [...templateTags, ...(tags ?? [])], wanted);
    }
    let file = await super.create(base);
    if (tags?.length) file = await this.setTags(file.meta.path, tags, []);
    if (wanted) file = await this.updateProps(file.meta.path, wanted);
    // A draft's first typing arrives with it, as the core writes it.
    if (body?.trim()) file = (await this.saveBody(file.meta.path, body.endsWith("\n") ? body : `${body}\n`, file.hash)).note;
    return file;
  }

  /** The preview keeps versions per note and board: a version's change to
   * its file. A board's version keeps the board before it. */
  async commitChanges(rev: string): Promise<ChangedFile[]> {
    for (const [path, list] of Object.entries(this.data.versions ?? {})) {
      const at = list.findIndex((v) => v.id === rev);
      if (at < 0) continue;
      const version = list[at]!;
      return [{ path, before: version.before !== undefined ? version.before : at > 0 ? list[at - 1]!.text : null, after: version.text }];
    }
    return [];
  }

  async agentsNow(since: number): Promise<AgentsNow> {
    const [sessions, proposals, policy] = await Promise.all([this.sessions(200), this.proposals(), this.agentPolicy()]);
    const pages = await this.pagesBySession();
    const modeFor = (project: string | null): AgentMode => {
      const own = project === null ? undefined : policy.projects[project];
      return own === undefined ? policy.active : own === "autonomous" && !policy.autonomousProjects.includes(project!) ? "balanced" : own;
    };
    return agentsIn({ now: this.now(), since, standIns: this.atWork, sessions, pages, proposals, modeFor, held: this.held, trust: this.data.trust ?? {} });
  }

  /** The pages each session changed, the latest first. */
  private async pagesBySession(): Promise<Map<string, string[]>> {
    const pages = new Map<string, string[]>();
    for (const commit of await this.history(null, 500)) {
      if (!commit.session) continue;
      const list = pages.get(commit.session) ?? [];
      for (const { path } of await this.commitChanges(commit.id)) if (!path.startsWith(".kasten/") && !list.includes(path)) list.push(path);
      pages.set(commit.session, list);
    }
    return pages;
  }
}
