// Pasting on a board: its own things when they are the newest copy, pictures
// and files as cards, web addresses as link cards, links to notes as their
// cards, and other words as a sticky, which a notice offers to split when
// they fall into parts. One step to undo each. Nothing is asked of the web.

import { placeOf } from "../../../workspace/links";
import { noteAt } from "../../../workspace/tree";
import { CARD } from "../model/geometry";
import { clearCorner, inRows, pickPaste, pieces, stickySize, type Clip, type Target } from "../model/pasted";
import type { Point } from "../model/placement";
import { copiedOn, lastCopied, newId, pasteThings, type Copied } from "./clipboard";
import type { BoardController } from "./controller";
import { addFiles, shapeOf } from "./dropped-files";
import { projectOf } from "./making";
import { select } from "./store";

/** Puts stickies with these words on the board in rows round `at`, off what is there. `instead` is taken off in the same step. */
async function addWords(board: BoardController, texts: readonly string[], at: Point, instead?: string): Promise<string[]> {
  const sizes = texts.map(stickySize);
  const { box } = inRows(sizes, at);
  const others = instead ? board.doc.nodes.filter((n) => n.id !== instead) : board.doc.nodes;
  const corner = clearCorner(others, instead ? box : { ...box, x: at.x - box.width / 2, y: at.y - box.height / 2 }, board.view());
  const { spots } = inRows(sizes, corner);
  const nodes = texts.map((text, i) => ({ id: newId(), type: "text", text, ...spots[i]!, ...sizes[i]! }));
  const applied = await board.commit([...(instead ? [{ kind: "remove" as const, ids: [instead] }] : []), { kind: "restore", nodes, edges: [] }]);
  if (!applied) return [];
  const ids = nodes.map((n) => n.id);
  select(board.store, ids);
  return ids;
}

/** Turns the pasted sticky into one for each part, unless somebody wrote on it since. */
async function split(board: BoardController, id: string, text: string, parts: readonly string[]): Promise<void> {
  const node = board.node(id);
  if (!node || node.text !== text) return board.deps.toast("The sticky was changed since, so it was left as it is");
  await addWords(board, parts, node, id);
}

/** Cards for notes and boards of the vault, and for web addresses. */
async function addTargets(board: BoardController, targets: readonly Target[], at: Point): Promise<void> {
  const notes = board.deps.notes();
  const shown = new Map(board.doc.nodes.flatMap((n) => (n.kind === "file" && n.file ? [[n.file, n.id] as const] : [])));
  const seen = new Set<string>();
  const wanted = targets.filter((target) => {
    const key = "path" in target ? target.path : target.url;
    if (seen.has(key)) return false;
    seen.add(key);
    return !("path" in target) || (target.path !== board.path && !shown.has(target.path));
  });
  const there = targets.flatMap((t) => ("path" in t && shown.has(t.path) ? [shown.get(t.path)!] : []));
  if (wanted.length === 0) {
    // A note's card goes on a board once: it is picked where it is.
    if (there.length > 0) select(board.store, there);
    const title = targets.length === 1 && "path" in targets[0]! ? noteAt(notes, targets[0].path)?.title : undefined;
    return board.deps.toast(there.length === 0 ? "This is the board itself" : title ? `“${title}” is on this board already` : "They are on this board already");
  }
  const sizes = wanted.map(() => CARD);
  const { box } = inRows(sizes, at);
  const { spots } = inRows(sizes, clearCorner(board.doc.nodes, { ...box, x: at.x - box.width / 2, y: at.y - box.height / 2 }, board.view()));
  const applied = await board.commit(wanted.map((target, i) => ("path" in target ? { kind: "card", path: target.path, ...spots[i]! } : { kind: "link", url: target.url, ...spots[i]! })));
  if (applied) select(board.store, applied.made);
}

/** Puts what `clip` holds on the board round `at`; false when there is nothing in it for a board. */
export async function pasteClip(board: BoardController, clip: Clip, at: Point): Promise<boolean> {
  const picked = pickPaste(clip, board.deps.notes(), placeOf({ path: board.path, project: projectOf(board.path) }));
  if (!picked) return false;
  if (picked.kind === "files") await addFiles(board, picked.files, at, shapeOf, true);
  else if (picked.kind === "cards") await addTargets(board, picked.targets, at);
  else {
    const [id] = await addWords(board, [picked.text], at);
    const parts = pieces(picked.text);
    if (id && parts.length > 1) board.deps.toast("Pasted as one sticky", { label: `Split into ${parts.length} stickies`, run: () => split(board, id, picked.text, parts) });
  }
  return true;
}

/** A paste event's contents on the board. Whether it was the board's to take. */
export function pasteFrom(board: BoardController, data: DataTransfer, at: Point): boolean {
  // Read now: the event's data is gone once this returns.
  const files = [...data.files];
  const own: Copied | null = copiedOn((type) => data.getData(type), files.length);
  if (own) {
    void pasteThings(board, own, at);
    return true;
  }
  const clip = { files, text: data.getData("text/plain"), html: data.getData("text/html") };
  if (files.length === 0 && !clip.text.trim()) return false;
  void pasteClip(board, clip, at);
  return true;
}

/** "Paste here" in the menu: reads the clipboard itself, which the system may ask about or refuse. */
export async function pasteHere(board: BoardController, at: Point): Promise<void> {
  const got: Record<string, string> = {};
  const files: File[] = [];
  try {
    for (const item of await navigator.clipboard.read()) {
      for (const type of item.types) {
        const blob = await item.getType(type);
        if (type.startsWith("image/")) files.push(new File([blob], `image.${type.slice(6).replace(/\+.*$/, "")}`, { type }));
        else if (type.startsWith("text/")) got[type] = await blob.text();
      }
    }
  } catch {
    // Not allowed: what this window copied last is all that can be known of it.
    const own = lastCopied();
    if (own) return pasteThings(board, own, at);
    return board.deps.toast("Click the board and press Ctrl+V to paste: the menu may not read the clipboard here");
  }
  const own = copiedOn((type) => got[type] ?? "", files.length);
  if (own) return pasteThings(board, own, at);
  if (!(await pasteClip(board, { files, text: got["text/plain"] ?? "", html: got["text/html"] ?? "" }, at))) board.deps.toast("There is nothing to paste");
}
