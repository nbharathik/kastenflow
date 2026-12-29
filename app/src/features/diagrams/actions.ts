// What a person does with diagrams, as the Diagrams view, the editor's menu
// and the palette ask for it: each is one call to the core's op and what
// follows (open tabs, the list, favourites, the notice). The core keeps the
// two files together and the links in order; nothing here writes a file.

import type { DiagramMoved, VaultClient } from "../../lib/vault/types";
import { pluginOff, turnPluginOn } from "../../plugins/off";
import { projectTitle } from "../boards/store";
import { usePrefs } from "../workspace/prefs";
import { flushOpenPage, reloadOpenPage } from "../workspace/page/open-page";
import { saveRecent } from "../workspace/recent";
import { useWorkspace, type OpenHow } from "../workspace/store";
import type { Say } from "../workspace/undo";
import { projectOfPath, stemOfPath, stemOfTitle, titleOfPath, validTitle } from "./names";
import { diagramChanged, diagramMoved, useDiagrams } from "./store";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Runs a vault call, showing its error as a notice instead of throwing. */
async function attempt<T>(run: (client: VaultClient) => Promise<T>, say: Say = useWorkspace.getState().toast, again?: () => unknown): Promise<T | null> {
  const client = useWorkspace.getState().client;
  if (!client) return null;
  try {
    return await run(client);
  } catch (err) {
    say(message(err), { failed: true, again });
    return null;
  }
}

/** Makes a diagram, in `project` or the library, and opens its editor at once (`template`: with the editor's own template dialog). */
export async function newDiagram(options: { project?: string | null; template?: boolean; title?: string; how?: OpenHow } = {}): Promise<string | null> {
  // With draw.io off there is nothing to draw it with: say so instead of leaving a diagram nobody can open.
  if (pluginOff("diagrams")) {
    useWorkspace.getState().toast("Turn on the draw.io plugin to make a diagram", { label: "Turn on", run: () => void turnPluginOn("diagrams") });
    return null;
  }
  const path = await attempt((c) => c.createDiagram(options.title ?? "Untitled diagram", options.project ?? null));
  if (!path) return null;
  diagramChanged(path);
  if (options.template) useDiagrams.setState({ templateFor: path });
  useWorkspace.getState().openPath(path, options.how);
  return path;
}

const known = (path: string) => useDiagrams.getState().list.find((d) => d.path === path);

/** Follows the moves an op made in its open editor, tabs, favourites and recent places, and reloads the pages whose links it rewrote. */
async function follow(from: string, moved: DiagramMoved): Promise<void> {
  const map = new Map(moved.moves);
  diagramMoved(from, moved.path);
  for (const [was, now] of map) usePrefs.getState().moveFavourite(was, now);
  const recent = useWorkspace.getState().recent.map((path) => map.get(path) ?? path);
  saveRecent(recent);
  useWorkspace.setState({ recent });
  useWorkspace.getState().followMoves(map);
  for (const path of moved.relinked) if (path.endsWith(".md")) reloadOpenPage(path);
  diagramChanged(from);
  diagramChanged(moved.path);
  // Its title and project are read from the list, by the notice and its Undo too.
  await useDiagrams.getState().load();
}

/** A new title: both files take the name, and every embed, link and card that named the file follows. */
export async function renameDiagram(path: string, title: string, say: Say = useWorkspace.getState().toast): Promise<string | null> {
  if (!validTitle(title)) {
    say("A title needs some text and no [ ] or | characters", "failed");
    return null;
  }
  if (stemOfTitle(title.trim()) === stemOfPath(path)) return path;
  const was = titleOfPath(path);
  await flushOpenPage();
  const moved = await attempt((c) => c.renameDiagram(path, title), say, () => renameDiagram(path, title));
  if (!moved) return null;
  await follow(path, moved);
  say(`Renamed “${was}” to “${titleOfPath(moved.path)}”`, { label: "Undo", run: (say) => renameDiagram(moved.path, was, say), fits: () => known(moved.path) !== undefined });
  return moved.path;
}

/** Moves a diagram to a project folder, or with null out of its project. */
export async function moveDiagram(path: string, project: string | null, say: Say = useWorkspace.getState().toast): Promise<string | null> {
  const from = projectOfPath(path);
  await flushOpenPage();
  const moved = await attempt((c) => c.moveDiagram(path, project), say, () => moveDiagram(path, project));
  if (!moved) return null;
  if (moved.moves.length === 0) return moved.path;
  await follow(path, moved);
  const title = titleOfPath(moved.path);
  say(project ? `Moved “${title}” to ${projectTitle(useWorkspace.getState().notes, project)}` : `Moved “${title}” out of its project`, {
    label: "Undo",
    run: (say) => moveDiagram(moved.path, from, say),
    fits: () => known(moved.path) !== undefined,
  });
  return moved.path;
}

/** Copies a diagram beside itself, and opens the copy when asked to. */
export async function duplicateDiagram(path: string, open = false): Promise<string | null> {
  await flushOpenPage();
  const copy = await attempt((c) => c.duplicateDiagram(path), undefined, () => duplicateDiagram(path, open));
  if (!copy) return null;
  diagramChanged(copy);
  await useDiagrams.getState().load();
  if (open) useWorkspace.getState().openPath(copy);
  useWorkspace.getState().toast(`Made “${titleOfPath(copy)}”`, { label: "Undo", run: (say) => useWorkspace.getState().trash(copy, false, say), fits: () => known(copy) !== undefined });
  return copy;
}

/** Imports files made elsewhere (`.drawio`, `.xml`, `.drawio.svg`, a PNG the editor made) as diagrams; says what came in. */
export async function importDiagrams(files: readonly File[], project: string | null): Promise<string[]> {
  const made: string[] = [];
  for (const file of files) {
    const path = await attempt(async (c) => c.importDiagram(file.name, new Uint8Array(await file.arrayBuffer()), project));
    if (path) made.push(path);
  }
  if (made.length > 0) {
    for (const path of made) diagramChanged(path);
    useWorkspace.getState().toast(made.length === 1 ? `Imported “${titleOfPath(made[0]!)}”` : `Imported ${made.length} diagrams`, { label: "Open", run: () => useWorkspace.getState().openPath(made[0]!) });
  }
  return made;
}

/** The file types the import takes. */
export const IMPORT_ACCEPT = ".drawio,.xml,.svg,.png";
