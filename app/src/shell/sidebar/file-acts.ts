// What the tree does with a file that is no page (a whiteboard, a deck, a
// diagram): another name, a copy, another project. Each is the action its own
// view has, loaded when it is first asked for, with that action's notice.

import { useWorkspace } from "../../features/workspace/store";
import { treeOf } from "../../features/workspace/tree";
import { useDecks } from "../../features/slides/store";
import type { SideRow } from "./rows";

type File = Pick<SideRow, "path" | "title">;

const isBoard = (path: string) => path.endsWith(".canvas");
const isDeck = (path: string) => path.endsWith(".deck");
const boards = () => import("../../features/boards/actions");
const decks = () => import("../../features/slides/deck-bulk");
const diagrams = () => import("../../features/diagrams/actions");

/** The folder of the project a file lies in, or null. */
export const projectOfFile = (path: string): string | null => /^projects\/([^/]+)\//.exec(path)?.[1] ?? null;

/** Runs one of them; what could not even be loaded says so. */
const run = (work: Promise<unknown>): void => void work.catch((err: unknown) => useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed"));

/** The deck at `path`, with what its actions need of it. */
function withDeck(path: string, act: (at: Awaited<ReturnType<typeof decks>>, client: NonNullable<ReturnType<typeof useWorkspace.getState>["client"]>, deck: ReturnType<typeof useDecks.getState>["list"][number]) => Promise<unknown>): void {
  const { client } = useWorkspace.getState();
  const deck = useDecks.getState().list.find((each) => each.path === path);
  if (client && deck) run(decks().then((at) => act(at, client, deck)));
}

export function renameFile({ path }: File, title: string): void {
  if (isBoard(path!)) run(boards().then((at) => at.renameBoard(path!, title)));
  else if (isDeck(path!)) withDeck(path!, (at, client, deck) => at.renameTo(client, deck, title));
  else run(diagrams().then((at) => at.renameDiagram(path!, title)));
}

export function duplicateFile({ path }: File): void {
  if (isBoard(path!)) run(boards().then((at) => at.duplicateBoard(path!)));
  else if (isDeck(path!)) withDeck(path!, (at, client, deck) => at.duplicateDecks(client, [deck]).then(at.tell));
  else run(diagrams().then((at) => at.duplicateDiagram(path!)));
}

/** To the project in `folder`, or with null out of its own. */
export function moveFile(path: string, folder: string | null): void {
  if (projectOfFile(path) === folder) return;
  const where = folder === null ? "Pages" : (treeOf(useWorkspace.getState().notes).projectNote.get(folder)?.title ?? folder);
  if (isBoard(path)) run(boards().then((at) => at.moveBoard(path, folder)));
  else if (isDeck(path)) withDeck(path, (at, client, deck) => at.moveDecks(client, [deck], folder, where).then(at.tell));
  else run(diagrams().then((at) => at.moveDiagram(path, folder, where)));
}
