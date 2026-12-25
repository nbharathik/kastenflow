// What a project's home does to the vault: its settings and summary go into
// the project page's properties (the core's update_props, one commit each);
// new pages, boards and quick notes are made in the project's folder.

import type { NoteMeta } from "../../lib/vault/types";
import { useBoards } from "../boards/store";
import { writeProps } from "../calendar/write";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { homeProp, type ProjectHomeSettings } from "./home";
import { still, type Say } from "../workspace/undo";
import { asItIs, rememberValues } from "../workspace/page/value-steps";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Writes the project page's `home` property; hiding offers Undo. False when it could not. */
export async function saveHome(project: NoteMeta, settings: ProjectHomeSettings, undo = true, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  const { client, noteChanged } = useWorkspace.getState();
  if (!client) return false;
  try {
    const before = asItIs(project);
    const saved = await writeProps(client, project.path, { home: homeProp(settings) });
    noteChanged(saved.meta);
    if (settings.shown && undo) rememberValues(before, saved.meta, ["home"]);
    if (!settings.shown && undo) say(`Hid the home of “${titleOf(saved.meta)}”. The page menu brings it back.`, { label: "Undo", run: (say) => saveHome(saved.meta, { ...settings, shown: true }, false, say), fits: () => still(saved.meta, (n) => n.props.home) });
    return true;
  } catch (err) {
    say(message(err), "failed");
    return false;
  }
}

/** Writes the project's one-line summary, or removes it when empty. */
export async function saveSummary(project: NoteMeta, text: string): Promise<void> {
  const { client, noteChanged, toast } = useWorkspace.getState();
  if (!client) return;
  const summary = text.replace(/\s+/g, " ").trim();
  try {
    const before = asItIs(project);
    const saved = await writeProps(client, project.path, { summary: summary || null });
    noteChanged(saved.meta);
    rememberValues(before, saved.meta, ["summary"]);
  } catch (err) {
    toast(message(err), "failed");
  }
}

/** A new, untitled page in the project, opened. */
export function newPage(folder: string): void {
  useWorkspace.getState().newPage({ project: folder });
}

/** A new whiteboard in the project, opened. */
export async function newBoard(folder: string, projectTitle: string): Promise<void> {
  const { client, openPath, toast } = useWorkspace.getState();
  if (!client) return;
  try {
    const path = await client.createBoard(`${projectTitle} board`, folder);
    await useBoards.getState().load();
    openPath(path);
  } catch (err) {
    toast(message(err), "failed");
  }
}
