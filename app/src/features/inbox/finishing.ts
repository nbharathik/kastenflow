// What finishes an item, one press each: filed in a project, a page or on a
// whiteboard, made a task or a page, written into the journal, put off, kept
// or thrown away. The item leaves the list at once (going.ts), the change
// follows, and one notice offers to undo it (changes.ts).

import { dayFrom, shortDay } from "../../lib/dates";
import type { NoteMeta } from "../../lib/vault/types";
import { useBoards } from "../boards/store";
import { announce, asksBeforeTrash, trashAll } from "../library/bulk";
import { taskProps } from "../tasks/task-props";
import type { Go } from "../workspace/overlays/move-places";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { noteAt, projects } from "../workspace/tree";
import type { NoticeHow, UndoNotice } from "../workspace/notices";
import type { Say, Worked } from "../workspace/undo";
import { change, doAll, type Change } from "./changes";
import { finish, hidden, showAgain } from "./going";
import { CAPTURE_TAG, FILED, isCapture, REVIEW_AFTER } from "./queue";
import type { Suggested } from "./suggest";
import { toJournal } from "./to-journal";

/** Out of the Inbox, to a project or to Pages. A capture in no project waits here wherever it lies, so its status says that it was dealt with. */
async function settle(item: Change, project: string | null): Promise<void> {
  if (!project && isCapture(item.note)) await item.props({ status: FILED });
  if (project ? item.note.project !== project : item.note.path.startsWith("inbox/")) await item.move(project);
}

const projectName = (folder: string): string => {
  const page = projects(useWorkspace.getState().notes).find((p) => p.project === folder);
  return page ? titleOf(page) : folder;
};

/** Moves the items to a project, or with null to Pages. */
export const fileIn = (paths: readonly string[], project: string | null): Promise<void> =>
  finish(paths, (going) => doAll(going, (note) => change(note, (item) => settle(item, project)), (what) => `Moved ${what} to ${project ? projectName(project) : "Pages"}`));

/** Puts the items in a page. */
export function putIn(paths: readonly string[], parent: string): Promise<void> {
  const into = noteAt(useWorkspace.getState().notes, parent);
  return finish(paths, (going) =>
    doAll(
      going,
      (note) =>
        change(note, async (item) => {
          if (isCapture(note) && !into?.project) await item.props({ status: FILED });
          await item.nest(parent);
        }),
      (what) => `Put ${what} in “${into ? titleOf(into) : parent}”`,
    ),
  );
}

/** Puts the items on a whiteboard, and files them where it is: in its project, or in Pages. */
export const putOnBoard = (paths: readonly string[], board: { path: string; title: string; project: string | null }): Promise<void> =>
  finish(paths, (going) =>
    doAll(
      going,
      (note) =>
        change(note, async (item) => {
          await settle(item, board.project ?? note.project ?? null);
          await item.board(board.path);
        }),
      (what) => `Put ${what} on “${board.title}”`,
    ),
  );

/** Puts the items on a whiteboard made for them. */
export async function putOnNewBoard(paths: readonly string[], title: string): Promise<void> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return;
  try {
    const path = await client.createBoard(title, null);
    void useBoards.getState().load();
    await putOnBoard(paths, { path, title, project: null });
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err), "failed");
  }
}

/** Does what a place suggested for an item, or picked in the "Move to" list, says. */
export function goThere(paths: readonly string[], go: Go | Suggested["go"]): Promise<void> {
  switch (go.kind) {
    case "move":
      return fileIn(paths, go.project);
    case "nest":
      return go.parent ? putIn(paths, go.parent) : fileIn(paths, null);
    case "board":
      return putOnBoard(paths, go.board);
    case "create":
      return finish(paths, async (going) => {
        const made = await useWorkspace.getState().create({ kind: "project", title: go.title, template: null }, false);
        const project = made?.meta.project;
        if (project) await doAll(going, (note) => change(note, (item) => settle(item, project)), (what) => `Moved ${what} to ${projectName(project)}`);
      });
  }
}

/** Makes each item a task: a page with its text, tagged `task`, in Pages or the project it is in. */
export const makeTask = (paths: readonly string[]): Promise<void> =>
  finish(paths, async (going) => {
    // Without the tag's own list a task starts as "Todo".
    const schemas = await useWorkspace.getState().client?.tagSchemas().catch(() => []);
    const props = taskProps(schemas?.find((s) => s.name.toLowerCase() === "task"));
    return doAll(
      going,
      (note) =>
        change(note, async (item) => {
          // A capture has a status of its own, with other values.
          await item.tags(["task"], isCapture(note) ? note.tags.filter((t) => t.toLowerCase() === CAPTURE_TAG) : []);
          await item.props(props);
          await toPage(item);
        }),
      (what) => (going.length === 1 ? `Made ${what} a task` : `Made ${what} tasks`),
    );
  });

async function toPage(item: Change): Promise<void> {
  await item.kind("page");
  if (item.path.startsWith("inbox/")) await item.move(null);
}

/** Keeps each item as a page of its own, in Pages. */
export const makePage = (paths: readonly string[]): Promise<void> =>
  finish(paths, (going) => doAll(going, (note) => change(note, toPage), (what) => (going.length === 1 ? `${what} is a page now` : `Made ${what} pages`)));

/** Keeps each item as the card it is, out of the Inbox. */
export const keepCard = (paths: readonly string[]): Promise<void> => finish(paths, (going) => doAll(going, (note) => change(note, (item) => settle(item, note.project ?? null)), (what) => `Kept ${what} as ${going.length === 1 ? "a card" : "cards"}`));

/** Puts the items off: they come back on `day`. */
export const putOff = (paths: readonly string[], day: string): Promise<void> =>
  finish(paths, (going) => doAll(going, (note) => change(note, (item) => item.props({ [REVIEW_AFTER]: day })), (what) => `Put off ${what} until ${shortDay(day)}`));

/** Has items that were put off back now. */
export const bringBack = (paths: readonly string[]): Promise<void> =>
  finish(paths, (going) => doAll(going, (note) => change(note, (item) => item.props({ [REVIEW_AFTER]: null })), (what) => `${what} ${going.length === 1 ? "is" : "are"} back in the Inbox`));

/** Writes the words of the items at the end of today's journal page, in the order they were caught, and moves the items to the trash. */
export const intoJournal = (paths: readonly string[]): Promise<void> => {
  const day = dayFrom(0);
  return finish(paths, (going) =>
    doAll(
      // The list has the newest first; a page reads from the top.
      [...going].reverse(),
      async (note) => {
        const done = await toJournal(note, day);
        if (done.left) useWorkspace.getState().toast(done.left, "failed");
        return done;
      },
      (what) => `Wrote ${what} into today's journal`,
    ),
  );
};

/** Moves the items to the trash. For many ask first (`asksBeforeTrash`). */
export const throwAway = (paths: readonly string[]): Promise<void> => finish(paths, (going) => (going.length === 1 ? trashOne(going[0]!) : trashMany(going)));
export { asksBeforeTrash };

async function trashOne(path: string): Promise<void> {
  const ws = useWorkspace.getState();
  const note = noteAt(ws.notes, path);
  // The window's own words and Undo; bringing it back also shows it.
  await ws.trash(path, false, (text: string, how?: NoticeHow) => {
    const action = typeof how === "object" && "label" in how && how.label === "Undo" && how.step === undefined ? (how as UndoNotice) : null;
    if (!note || !action) return ws.toast(text, how as "failed");
    ws.toast(text, {
      ...action,
      label: "Undo",
      run: async (say) => {
        const done = await hidden([note], () => Promise.resolve(action.run(say)));
        if (done) showAgain(path);
        return done;
      },
    });
  });
}

async function trashMany(paths: string[]): Promise<void> {
  const ws = useWorkspace.getState();
  if (!ws.client) return;
  const { notes } = ws;
  const items = paths.map((path) => noteAt(notes, path)).filter((n): n is NoteMeta => n !== undefined);
  const done = await trashAll(
    { client: ws.client, notes: () => useWorkspace.getState().notes, noteChanged: ws.noteChanged, refresh: ws.refresh, move: async () => null, trash: (path) => ws.trash(path, true), noun: "item" },
    paths,
  );
  const { undo } = done;
  if (!undo) return announce(done, ws.toast);
  const back = async (say: Say): Promise<Worked> => {
    const worked = await hidden(items, () => Promise.resolve<Worked>(undo(say)));
    showAgain(paths[0]!);
    return worked;
  };
  announce({ ...done, undo: back }, ws.toast);
}
