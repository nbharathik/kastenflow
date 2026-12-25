// The health report as the sections of a page. Each section says how things
// stand in a word (its level) and a sentence, and lists what to look at: where
// each issue opens, and, where there is one, the repair it offers (a preview
// of an existing operation; nothing is done from here). Pure: it reads what it
// is given and changes nothing.

import { relativeTime } from "../../lib/dates";
import type { BackupStatus } from "../../lib/vault/backup-types";
import type { Health, HistoryTrouble, SecondCopy } from "../../lib/vault/health-types";
import type { DiagramInfo, NoteMeta, Problem, VerifyReport } from "../../lib/vault/types";
import { fromOtherComputer, originalOf } from "../backup/copies";
import { syncStateOf } from "../backup/sync-state";
import { triedWords } from "../backup/trial";
import type { SaveState } from "../workspace/page/page-session";
import type { GroupId, PartId } from "../workspace/views/settings/index";
import { missingTitle, stillThere } from "./problems";

export type Level = "ok" | "info" | "warn" | "fail";
export type SectionId = "saving" | "backup" | "external" | "unlisted" | "proposals" | "automations" | "references" | "linked" | "meaning" | "capability";

/** Where an issue opens: a note, board, deck or diagram; the Review or Automations view; or a place in Settings. */
export type Goto = { path: string } | { view: "review" | "automations" } | { settings: GroupId | PartId; row?: string };

/** A repair on offer. Each is an operation the app already has; the page shows what it would do before it does it. */
export type Repair =
  | { kind: "trash-copy"; copy: string; original: string | null }
  | { kind: "create-page"; title: string; project: string | null }
  | { kind: "redraw-picture"; diagram: string; title: string }
  | { kind: "start-history"; backedUp?: boolean }
  | { kind: "history-from-backup" }
  | { kind: "history-from-file" }
  | { kind: "clean-git"; mark: string }
  | { kind: "trust-git"; mark: string }
  | { kind: "write-settings" };

export interface Issue {
  id: string;
  text: string;
  /** Smaller words under the text, such as the path. */
  detail?: string;
  go?: Goto;
  /** The copy whose page waits for a choice between two versions. */
  choose?: string;
  repair?: Repair;
  /** A second version to look at beside its original, and to keep one of the two. */
  compare?: SecondCopy;
}

export interface Section {
  id: SectionId;
  title: string;
  level: Level;
  summary: string;
  issues: Issue[];
}

export interface HealthInput {
  health: Health;
  /** The save state of every page that has one, by path. */
  saves: Readonly<Record<string, SaveState>>;
  /** The last commit or push the core could not finish. */
  commitError: string | null;
  /** The last check's problems, when one was run in this window. */
  report: VerifyReport | null;
  diagrams: readonly DiagramInfo[];
  notes: readonly NoteMeta[];
  /** Where the vault syncs to, and the backup's richer status; without them the sync is said from the report alone. */
  remote?: string | null;
  backup?: BackupStatus | null;
  /** The copies that wait for a choice, as the core lists them; null while that is not known. */
  clashes?: ReadonlySet<string> | null;
  /** Whether the diagram editor is installed; null while that is not known. */
  editorInstalled: boolean | null;
  browser: { available: boolean; on: boolean };
  now?: number;
}

const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

const plural = (n: number, one: string, other: string) => `${n} ${n === 1 ? one : other}`;

function saving({ health, saves, commitError }: HealthInput): Section {
  const failed = Object.keys(saves).find((path) => saves[path] === "failed");
  const writing = Object.values(saves).some((s) => s === "edited" || s === "saving");
  const { unindexed } = health.index;
  const told = health.notices ?? [];
  const { pending } = health.history;
  let level: Level = "ok";
  let summary = "All changes are saved.";
  const issues: Issue[] = health.configProblem ? [{ id: "settings-file", text: "Write the settings file again", detail: ".kasten/config.yaml", repair: { kind: "write-settings" } }] : [];
  if (failed !== undefined) {
    level = "fail";
    summary = `${failed} could not be saved. Your edits are still in the window.`;
  } else if (commitError && !health.history.trouble) {
    level = "fail";
    summary = `History could not be updated: ${commitError}`;
  } else if (health.configProblem) {
    // Nothing is lost, but the file needs a look; the rest says which settings are in force until then.
    level = "warn";
    summary = `The vault's settings file could not be read. ${health.configProblem}.`;
  } else if (writing) {
    level = "info";
    summary = "Your latest edits are being written.";
  } else if (unindexed > 0) {
    level = "info";
    summary = `${plural(unindexed, "file is", "files are")} not in the search index yet.`;
  } else if (told.length > 0) {
    level = "info";
    summary = `${told.join(". ")}.`;
  } else if (pending > 0) {
    level = "info";
    summary = `${plural(pending, "edit is", "edits are")} saved and waiting for ${pending === 1 ? "its" : "their"} history entry.`;
  }
  return { id: "saving", title: "Saving and indexing", level, summary, issues };
}

/** The ways back to a history, when the vault's own cannot be used. */
function damagedHistory({ what, off, asks }: HistoryTrouble, inBackup: boolean): Section {
  const issues: Issue[] = asks ? [
    { id: "clean-git", text: "Open without these settings", detail: "The right one for a vault somebody gave you.", repair: { kind: "clean-git", mark: asks.mark } },
    { id: "trust-git", text: "Trust this folder", detail: `Only when you set this up yourself: ${asks.found.join(", ")}.`, repair: { kind: "trust-git", mark: asks.mark } },
  ] : [
    ...(inBackup ? [{ id: "history-from-backup", text: "Bring the history back from your backup", detail: "The best way: every version it holds is there at once.", repair: { kind: "history-from-backup" } as const }] : []),
    { id: "history-from-file", text: "Bring the history back from a backup file", repair: { kind: "history-from-file" } },
    { id: "start-history", text: "Start a new history", repair: { kind: "start-history", backedUp: inBackup } },
  ];
  return { id: "backup", title: "History and backup", level: "warn", summary: off === false ? `Nothing is backed up: ${what}. New versions are kept on this computer only.` : `History is off: ${what}. Your pages open and save as always, but no version of them is kept and nothing is backed up.`, issues };
}

/** How the sync stands, in the words the status bar and Settings use (backup/sync-state.ts), with the pages two computers changed. */
function sync({ health, notes, remote = null, backup = null, clashes, now }: HealthInput): Section {
  if (health.history.trouble) return damagedHistory(health.history.trouble, health.history.inBackup ?? false);
  const copies = health.conflicts.filter(fromOtherComputer);
  const issues = copies.map((copy) => copyIssue(copy, notes, clashes, "Two computers changed the same lines."));
  const waiting = issues.filter((issue) => issue.choose).length;
  const said = syncStateOf({ history: health.history.on, remote, backup: health.backup, backupFile: health.backupFile, pending: health.history.pending }, backup, waiting, now);
  let level: Level = said.state === "attention" ? (said.tone === "failing" ? "fail" : "warn") : said.state === "upToDate" ? (issues.length > 0 ? "warn" : "ok") : "info";
  // The clashes have a line each; anything else is put right in Settings. History first: there is nothing to sync without it.
  const { action } = said;
  if (action && action.id !== "clashes") {
    const go: Goto = action.id === "history" ? { settings: "history", row: "history.history" } : { settings: "backup" };
    issues.unshift({ id: "backup", text: action.id === "history" ? "History is off" : "Sync settings", go });
  }
  let summary = `${ended(said.label)} ${ended(said.detail)}`.trim() + (health.history.on ? " History is on." : "");
  const left = health.backup.leftOut ?? [];
  const big = backup?.skipped ?? [];
  if (left.length + big.length > 0) {
    if (level === "ok" || level === "info") level = "warn";
    summary = `${summary} ${plural(left.length + big.length, "file is", "files are")} not in it.`;
    issues.push(...left.map(({ path, why }) => ({ id: `left:${path}`, text: `Not in the history or the backup: ${path}`, detail: `${capital(why)}. It is tried again every ten minutes.`, go: { path } })));
    issues.push(...big.map(({ path }) => ({ id: `big:${path}`, text: `Too big for the backup: ${path}`, detail: "GitHub takes files up to 100 MB. Move it out of the vault, or shrink it.", go: { path } })));
  }
  // A rule of the person's own, so nothing is wrong: said, and no warning.
  const own = health.keptOut ?? [];
  if (own.length > 0) {
    if (level === "ok") level = "info";
    summary = `${summary} Your .gitignore keeps ${plural(own.length, "page", "pages")} out of the history and the backup.`;
    issues.push(...own.map((path) => ({ id: `ignored:${path}`, text: `Kept out by your .gitignore: ${path}`, detail: "Only this computer has it, and no earlier version of it is kept.", go: { path } })));
  }
  const { trial } = health;
  if (trial) {
    summary = `${summary} ${triedWords(trial, now)}`;
    if (trial.problems.length > 0) {
      level = "fail";
      issues.push(...trial.problems.map((text) => ({ id: `trial:${text}`, text, detail: "Found when the backup was tried. Back up now, then try it again.", go: { settings: "backup", row: "backup.trial" } as const })));
    }
  }
  return { id: "backup", title: "Sync", level, summary, issues };
}

/** One second version of a page: where it is, the choice between the two where both are there, and the way to put it away. */
function copyIssue(copy: string, notes: readonly NoteMeta[], clashes: ReadonlySet<string> | null | undefined, why: string): Issue {
  const original = originalOf(copy);
  const there = original !== null && notes.some((n) => n.path === original);
  return {
    id: `copy:${copy}`,
    text: copy,
    detail: there ? `${why} The page is ${original}.` : `${why} The page itself is not at its old place any more.`,
    go: { path: copy },
    ...((clashes ? clashes.has(copy) : there && fromOtherComputer(copy)) ? { choose: copy } : {}),
    repair: { kind: "trash-copy", copy, original: there ? original : null },
  };
}

/** A sentence with its full stop, whoever wrote it. */
const ended = (text: string): string => (text === "" || /[.!?]$/.test(text) ? text : `${text}.`);

function external({ health }: HealthInput): Section {
  // Those a sync kept are in its own section, with the choice between the two.
  const copies = (health.copies ?? []).filter((copy) => !fromOtherComputer(copy.path));
  const issues: Issue[] = copies.map((copy) => {
    const { path, original, by } = copy;
    return {
      id: `copy:${path}`,
      text: path,
      detail: original ? `Left by ${by}. The original is ${original}.` : `Left by ${by}. The original is not at its old place any more.`,
      ...(original ? { compare: copy } : { go: { path }, repair: { kind: "trash-copy" as const, copy: path, original: null } }),
    };
  });
  const n = issues.length;
  const said = n > 0 ? `${plural(n, "page has", "pages have")} a second version. Compare them and keep one.` : "No page has a second version.";
  const blind = health.watching === false;
  return {
    id: "external",
    title: "External changes",
    level: n > 0 ? "warn" : blind ? "info" : "ok",
    summary: blind ? `${said} This folder does not report changes, so KastenFlow looks for them every few minutes.` : said,
    issues,
  };
}

/** What is in the folder and in no list: shown only when there is some. */
function unlisted({ health }: HealthInput): Section[] {
  const folders: Issue[] = (health.unread ?? []).map((path) => ({ id: `unread:${path}`, text: path, detail: "This folder could not be read, so what is in it shows nowhere. Your account may not have the right to open it." }));
  const files: Issue[] = (health.unlisted ?? []).map(({ path, why }) => ({ id: `unlisted:${path}`, text: path, detail: `${capital(why)}.` }));
  const issues = [...folders, ...files];
  if (issues.length === 0) return [];
  const parts = [folders.length > 0 && plural(folders.length, "folder", "folders"), files.length > 0 && plural(files.length, "page", "pages")].filter(Boolean);
  return [{ id: "unlisted", title: "Not in any list", level: "warn", summary: `${parts.join(" and ")} cannot be shown or searched. The rest of the vault works as always.`, issues }];
}

function proposals({ health }: HealthInput): Section {
  const n = health.proposals;
  const issues: Issue[] = n > 0 ? [{ id: "proposals", text: "Review the proposed changes", go: { view: "review" } }] : [];
  return { id: "proposals", title: "Proposed changes", level: n > 0 ? "info" : "ok", summary: n > 0 ? `${plural(n, "change is", "changes are")} waiting for your review.` : "Nothing is waiting for review.", issues };
}

/** Automations whose last run failed: shown only when there is one. */
function automations({ health, now }: HealthInput): Section[] {
  const failed = health.automations ?? [];
  if (failed.length === 0) return [];
  const issues: Issue[] = failed.map(({ path, title, problem, when }) => ({
    id: `automation:${path}`,
    text: title,
    detail: `${problem ? `${capital(problem.replace(/\.$/, ""))}. ` : ""}Last run ${relativeTime(when, now)}.`,
    go: { view: "automations" },
  }));
  return [{ id: "automations", title: "Automations", level: "warn", summary: `${plural(issues.length, "automation", "automations")} could not finish the last run. Nothing of it was written.`, issues }];
}

function problemIssue(problem: Problem, id: string, notes: readonly NoteMeta[]): Issue {
  const base: Issue = { id, text: problem.detail, ...(problem.path ? { detail: problem.path, go: { path: problem.path } } : { go: { settings: "history", row: "history.check" } }) };
  if (problem.path) {
    const title = missingTitle(problem);
    if (title) return { ...base, repair: { kind: "create-page", title, project: notes.find((n) => n.path === problem.path)?.project ?? null } };
  }
  if (problem.kind === "diagram-picture" && problem.path) {
    const diagram = problem.path.replace(/\.svg$/, "");
    return { ...base, repair: { kind: "redraw-picture", diagram, title: diagram.replace(/^.*\//, "") } };
  }
  return base;
}

/** Every problem as an issue, named by what it is and not by its place, so that a row stays the same one when another is put right. */
function problemIssues(problems: readonly Problem[], notes: readonly NoteMeta[]): Issue[] {
  const seen = new Map<string, number>();
  return problems.map((problem) => {
    const what = `${problem.kind}:${problem.path ?? ""}:${problem.detail}`;
    const before = seen.get(what) ?? 0;
    seen.set(what, before + 1);
    return problemIssue(problem, before > 0 ? `${what}:${before}` : what, notes);
  });
}

function references({ health, report, notes, now }: HealthInput): Section {
  if (report) {
    const problems = stillThere(report.problems, notes);
    const n = problems.length;
    return {
      id: "references",
      title: "References and files",
      level: n > 0 ? "warn" : "ok",
      summary: n > 0 ? `${plural(n, "problem", "problems")} in ${plural(report.notes, "note", "notes")}.` : `All ${plural(report.notes, "note", "notes")} look fine.`,
      issues: problemIssues(problems, notes),
    };
  }
  const last = health.lastCheck;
  if (!last) return { id: "references", title: "References and files", level: "info", summary: "The vault is not checked yet. Check now looks for broken links, missing pictures and damaged history.", issues: [] };
  const n = last.problems;
  return {
    id: "references",
    title: "References and files",
    level: n > 0 ? "warn" : "ok",
    summary: n > 0 ? `${plural(n, "problem", "problems")} at the last check, ${relativeTime(last.time, now)}. Check now to see them.` : `No problems at the last check, ${relativeTime(last.time, now)}.`,
    issues: [],
  };
}

function linked({ diagrams }: HealthInput): Section {
  const issues: Issue[] = diagrams
    .filter((d) => d.preview !== "fresh" || d.problem)
    .map((d) => ({
      id: `picture:${d.path}`,
      text: `${d.title}: ${d.problem ? "cannot be read" : d.preview === "missing" ? "no picture yet" : d.preview === "draft" ? "the picture is a draft; the editor draws the exact one" : "the picture is out of date"}`,
      detail: d.problem ?? d.path,
      go: { path: d.path },
      ...(d.problem ? {} : { repair: { kind: "redraw-picture" as const, diagram: d.path, title: d.title } }),
    }));
  return {
    id: "linked",
    title: "Linked pictures",
    level: issues.length > 0 ? "warn" : "ok",
    summary: issues.length > 0 ? `${plural(issues.length, "diagram has", "diagrams have")} a picture that does not show the diagram as it is now. Pages and slides show the picture.` : "Every diagram's picture shows the diagram as it is now.",
    issues,
  };
}

function meaning({ health }: HealthInput): Section {
  const m = health.meaning;
  if (!m || !m.provider) return { id: "meaning", title: "Search by meaning", level: "info", summary: "Search by meaning is off. Searching still finds the words you type.", issues: [] };
  const covered = `${m.done} of ${m.total} notes are prepared${m.running ? " (running)" : ""}.`;
  return { id: "meaning", title: "Search by meaning", level: m.done < m.total ? "info" : "ok", summary: covered, issues: [] };
}

function capability({ editorInstalled, browser }: HealthInput): Section {
  const issues: Issue[] = [];
  if (editorInstalled === false) issues.push({ id: "editor", text: "The diagram editor is not installed. Diagrams show as pictures; drawing and editing need it.", go: { settings: "diagrams", row: "diagrams.editor" } });
  if (browser.available && !browser.on) issues.push({ id: "browser", text: "The browser is off. Slides cannot show a web page beside them until it is turned on.", go: { settings: "browser", row: "browser.enabled" } });
  const editor = editorInstalled === null ? "Diagram editor: not known yet" : editorInstalled ? "Diagram editor: installed" : "Diagram editor: not installed";
  const web = !browser.available ? "Web browser: needs the desktop app" : browser.on ? "Web browser: on" : "Web browser: off";
  return { id: "capability", title: "Drawing and the browser", level: issues.length > 0 ? "info" : "ok", summary: `${editor}. ${web}.`, issues };
}

/** The sections of the health page, in the order the page shows them. */
export function sectionsOf(input: HealthInput): Section[] {
  return [saving(input), sync(input), external(input), ...unlisted(input), proposals(input), ...automations(input), references(input), linked(input), meaning(input), capability(input)];
}
