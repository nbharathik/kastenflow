// What the project's overview writes: its sections and its pinned pages, each
// one change to the project page's properties that Ctrl+Z takes back.

import type { NoteMeta } from "../../../lib/vault/types";
import { writeProps } from "../../calendar/write";
import { shifted } from "../../dashboard/sections";
import { asItIs, rememberValues } from "../../workspace/page/value-steps";
import { useWorkspace } from "../../workspace/store";
import type { ProjectSection } from "../home";
import { PANEL_KEY, panelProp, PINNED_KEY, pinOf, pinsOf } from "./choice";

async function write(project: NoteMeta, key: string, value: unknown): Promise<boolean> {
  const { client, noteChanged, toast } = useWorkspace.getState();
  if (!client) return false;
  try {
    const before = asItIs(project);
    const saved = await writeProps(client, project.path, { [key]: value });
    noteChanged(saved.meta);
    rememberValues(before, saved.meta, [key]);
    return true;
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err), "failed");
    return false;
  }
}

export const savePanel = (project: NoteMeta, sections: readonly ProjectSection[]): Promise<boolean> => write(project, PANEL_KEY, panelProp(sections));

const savePins = (project: NoteMeta, pins: readonly string[]) => write(project, PINNED_KEY, pins.length > 0 ? pins : null);

/** Whether `note` is among the project's pinned pages. */
export const isPinned = (project: Pick<NoteMeta, "props">, note: Pick<NoteMeta, "id" | "path">): boolean => pinsOf(project.props).some((pin) => pin === note.id || pin === note.path);

/** Pins a page at the end of the list, or lets go of it. */
export function togglePin(project: NoteMeta, note: Pick<NoteMeta, "id" | "path">): Promise<boolean> {
  const now = asItIs(project);
  const pins = pinsOf(now.props);
  return savePins(now, isPinned(now, note) ? pins.filter((pin) => pin !== note.id && pin !== note.path) : [...pins, pinOf(note)]);
}

/** Moves a pinned page one place up or down. */
export async function movePin(project: NoteMeta, note: Pick<NoteMeta, "id" | "path">, step: -1 | 1): Promise<boolean> {
  const now = asItIs(project);
  const pins = pinsOf(now.props);
  const pin = pins.find((p) => p === note.id || p === note.path);
  if (pin === undefined) return false;
  const next = shifted(pins, pin, step);
  return next.join("\n") !== pins.join("\n") && savePins(now, next);
}
