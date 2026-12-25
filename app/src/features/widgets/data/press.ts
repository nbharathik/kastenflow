// Doing what a button says. Each deed is one change by the vault's own calls,
// on what is saved: the open page's typing is written first and the page takes
// the answer in after. The notice's Undo takes back exactly what was done, or
// nothing when it changed since.

import { dayFrom } from "../../../lib/dates";
import type { BatchChange, PageBlock } from "../../../lib/vault/batch-types";
import type { NoteFile, VaultClient } from "../../../lib/vault/types";
import { hasHeading, TODO_HEADING } from "../../dashboard/todo-actions";
import { dayStem, timedLine } from "../../journal/project/entry";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { plainRefusal } from "../../tags/views/table/bulk-run";
import { flushPath, takeIn } from "../../workspace/page/open-page";
import { newPageHome } from "../../workspace/page/new-page-home";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { NoLongerFits } from "../../workspace/take-back";
import { noteAt } from "../../workspace/tree";
import { undoCommitted, untouched, type UndoAction } from "../../workspace/undo";
import type { Deed } from "./deeds";

/** A second press this soon after the first is the same one. */
const TWICE_MS = 600;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const bodyOf = (note: NoteFile) => splitFrontmatter(note.text).body;

/** Takes in a write to a note: the lists, and the pages open on it. */
function landed(note: NoteFile): void {
  useWorkspace.getState().noteChanged(note.meta);
  takeIn(note);
}

const pressed = new Map<string, { at: number; busy: boolean }>();

/** Runs `run` unless the button `key` is still at work or was pressed a moment ago. False when it was not run. */
export async function once(key: string, run: () => Promise<unknown>): Promise<boolean> {
  const last = pressed.get(key);
  const now = Date.now();
  if (last && (last.busy || Math.abs(now - last.at) < TWICE_MS)) return false;
  const mine = { at: now, busy: true };
  pressed.set(key, mine);
  try {
    await run();
  } finally {
    mine.busy = false;
  }
  return true;
}

/** Does it, and says what was done or why not. `source` is the widget's own text, to find the list below it. True when it was done. */
export async function doDeed(deed: Deed, source: () => string): Promise<boolean> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return false;
  try {
    switch (deed.kind) {
      case "add task":
        return await addTask(client, deed);
      case "new page":
        return await makePage(deed);
      case "journal line":
        return await addToJournal(client, deed);
      default:
        return await tickAll(client, deed, source);
    }
  } catch (err) {
    toast(message(err), "failed");
    return false;
  }
}

async function addTask(client: VaultClient, { words, page, here, under }: Deed): Promise<boolean> {
  if (!page || !words) return false;
  const path = page.path;
  const line = `- [ ] ${words}`;
  await flushPath(path);
  const before = bodyOf(await client.read(path));
  const heading = under ?? (hasHeading(before, TODO_HEADING) ? TODO_HEADING : null);
  const makes = heading !== null && !hasHeading(before, heading);
  const saved = await client.append(path, makes ? `## ${heading}\n\n${line}` : line, makes ? null : heading);
  landed(saved);
  const added: Added = { lines: makes ? [`## ${heading}`, line] : [line], before, after: bodyOf(saved) };
  useWorkspace.getState().toast(`Added “${words}”${here ? "" : ` to “${titleOf(page)}”`}`, { label: "Undo", ...undoAdded(saved.meta.path, added) });
  return true;
}

async function addToJournal(client: VaultClient, { words, project, under }: Deed): Promise<boolean> {
  if (!words) return false;
  const day = dayFrom();
  const path = project ? `${dayStem(project, day)}.md` : `journal/${day.slice(0, 4)}/${day}.md`;
  await flushPath(path);
  const before = noteAt(useWorkspace.getState().notes, path) ? bodyOf(await client.read(path)) : "";
  const line = timedLine(words);
  const saved = await client.journalAppend(day, line, under, project);
  landed(saved);
  const added: Added = { lines: under && !hasHeading(before, under) ? [`## ${under}`, line] : [line], before, after: bodyOf(saved) };
  useWorkspace.getState().toast(`Added “${words}” to today's journal`, { label: "Undo", ...undoAdded(saved.meta.path, added) });
  return true;
}

async function makePage({ words, page, template }: Deed): Promise<boolean> {
  if (!words) return false;
  const made = await useWorkspace.getState().create({ kind: "page", title: words, template, ...newPageHome(page ?? undefined) });
  if (!made) return false;
  useWorkspace.getState().toast(`Made “${titleOf(made.meta)}”`, {
    label: "Undo",
    run: (say) => useWorkspace.getState().trash(made.meta.path, false, say),
    fits: () => untouched(made),
  });
  return true;
}

/** Lines written at the end of a page or a section, and the body before and after. */
export interface Added {
  lines: readonly string[];
  before: string;
  after: string;
}

const linesIn = (body: string) => body.split(/(?<=\n)/).filter((line) => line !== "");
const bare = (line: string) => line.replace(/\r?\n$/, "");

/** The number of the added line in `after`, when `after` is `before` with nothing but these lines (and empty ones) put in; else -1. */
function placeAdded({ lines, before, after }: Added): number {
  const [was, is] = [linesIn(before).map(bare), linesIn(after).map(bare)];
  let start = 0;
  while (start < was.length && was[start] === is[start]) start++;
  let end = 0;
  while (end < was.length - start && was.at(-1 - end) === is.at(-1 - end)) end++;
  const between = (all: string[]) => all.slice(start, all.length - end).filter((line) => line.trim() !== "");
  if (between(was).length > 0 || between(is).join("\n") !== lines.join("\n")) return -1;
  return is.lastIndexOf(lines.at(-1)!, is.length - end - 1);
}

const placesOf = (lines: readonly string[], line: string) => lines.flatMap((one, i) => (bare(one) === line ? [i] : []));

/** `body` as it was before `added`: byte for byte when nothing else changed, else without that line alone. Null when the
 * line is not there any more, says something else by now, or nobody can tell which of two that say the same it is. */
export function takenOut(body: string, added: Added): string | null {
  const place = placeAdded(added);
  if (body === added.after && place >= 0) return added.before;
  const lines = linesIn(body);
  const line = added.lines.at(-1)!;
  const heading = added.lines.length > 1 ? added.lines[0]! : null;
  const [then, now] = [placesOf(linesIn(added.after), line), placesOf(lines, line)];
  const at = now.length === 1 && then.length === 1 ? now[0] : now.length === then.length ? now[then.indexOf(place)] : undefined;
  if (at === undefined) return null;
  let from = at;
  // A heading made for it goes with it, unless something else stands under it by now.
  if (heading !== null) {
    let top = at - 1;
    while (top >= 0 && lines[top]!.trim() === "") top--;
    const next = lines.slice(at + 1).find((one) => one.trim() !== "");
    if (top >= 0 && bare(lines[top]!) === heading && (next === undefined || /^#{1,6}\s/.test(next))) from = top;
  }
  return [...lines.slice(0, from), ...lines.slice(at + 1)].join("");
}

function undoAdded(path: string, added: Added): UndoAction {
  const gone = () => new NoLongerFits("Not undone, because that line changed since");
  return {
    run: async () => {
      const { client } = useWorkspace.getState();
      if (!client) return false;
      await flushPath(path);
      const fresh = await client.read(path);
      const body = takenOut(bodyOf(fresh), added);
      if (body === null) throw gone();
      const { status, note } = await client.saveBody(path, body, fresh.hash);
      landed(note);
      if (status === "conflict") throw gone();
      return true;
    },
  };
}

const sameWords = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const headingText = (block: PageBlock) => block.heading_path.at(-1) ?? "";

/** Whether the block is the widget `source`; the vault gives the first 400 characters of a block. */
function isWidget(block: PageBlock, source: string): boolean {
  const cut = block.text.endsWith("…") && block.text.length > 400;
  const [fence = "", ...rest] = (cut ? block.text.slice(0, -1) : block.text).split("\n");
  if (block.kind !== "code" || !/^\s*(`{3,}|~{3,})\s*widget\b/i.test(fence)) return false;
  const wanted = source.replace(/\r\n/g, "\n").trim();
  if (cut) return wanted.startsWith(rest.join("\n").trimStart());
  return rest.join("\n").replace(/\n?\s*(`{3,}|~{3,})\s*$/, "").trim() === wanted;
}

/** The lists meant: all under the heading `under`, down to the next heading of its level or above, or the first one below
 * the widget (`source` null: the first of the page). A sentence when there is none. */
export function listsMeant(blocks: readonly PageBlock[], under: string | null, source: string | null): readonly PageBlock[] | string {
  const hasTodos = (block: PageBlock) => (block.todos?.length ?? 0) > 0;
  if (under !== null) {
    const at = blocks.findIndex((block) => block.kind === "heading" && sameWords(headingText(block), under));
    if (at < 0) return `There is no heading “${under}” there`;
    const level = blocks[at]!.level ?? 1;
    const end = blocks.findIndex((block, i) => i > at && block.kind === "heading" && (block.level ?? 1) <= level);
    const lists = blocks.slice(at + 1, end < 0 ? undefined : end).filter(hasTodos);
    return lists.length > 0 ? lists : `There are no to-dos under “${under}”`;
  }
  const from = source === null ? 0 : blocks.findIndex((block) => isWidget(block, source));
  if (from < 0) return "Which list is meant is not clear: name its heading in the button's settings";
  const first = blocks.slice(from).find(hasTodos);
  return first ? [first] : source === null ? "There are no to-dos in that page" : "There is no list with to-dos below this button";
}

/** Ticks or unticks a whole list, as one commit. Each block is named by what it says now, so that one that changes
 * meanwhile refuses the whole change instead of ticking something else. */
async function tickAll(client: VaultClient, { kind, page, here, under }: Deed, source: () => string): Promise<boolean> {
  const { toast } = useWorkspace.getState();
  if (!page) return false;
  const done = kind === "tick list";
  const path = page.path;
  await flushPath(path);
  const { blocks, truncated } = await client.pageBlocks(path);
  const lists = listsMeant(blocks, under, here ? source() : null);
  if (typeof lists === "string") {
    toast(truncated ? "This page is too long for a button to find its list" : lists, "failed");
    return false;
  }
  const steps = lists.flatMap((list) => list.todos!.filter((todo) => todo.done !== done).map(({ line }) => ({ op: "set_todo", block: { block: list.id, hash: list.hash }, line, done })));
  if (steps.length === 0) {
    toast(done ? "Everything is ticked already" : "Nothing is ticked");
    return false;
  }
  const change: BatchChange = { kind: "edit_page", path, steps };
  const reread = async () => landed(await client.read(path));
  let commit: string | null;
  try {
    ({ commit } = await client.runBatch([change], `${done ? "Tick" : "Untick"} a list in ${titleOf(page)}`));
  } catch (err) {
    toast(plainRefusal(message(err)), "failed");
    return false;
  }
  await reread();
  const what = `${steps.length} to-do${steps.length === 1 ? "" : "s"}`;
  toast(`${done ? "Ticked" : "Unticked"} ${what}`, undoCommitted(commit, { said: `${done ? "Unticked" : "Ticked"} them again`, then: reread }));
  return true;
}
