// What a person does with an automation from the list or its page. Each says
// what came of it, and the list is read again.

import { said } from "../../lib/said";
import { say } from "../../lib/say";
import { projects } from "../workspace/tree";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { undoCommitted } from "../workspace/undo";
import { openAutomation } from "./requests";
import type { Automation, Run } from "./types";
import { loadAutomations, useAutomationStore } from "./useAutomations";

/** A project's title from its folder, for the sentences. */
export function projectName(folder: string): string {
  const page = projects(useWorkspace.getState().notes).find((p) => p.project === folder);
  return page ? titleOf(page) : folder;
}

/** Shows a change at once; the list read afterwards says how it really is. */
function show(path: string, patch: Partial<Automation>): void {
  useAutomationStore.setState((s) => ({ list: s.list?.map((one) => (one.path === path ? { ...one, ...patch } : one)) ?? null }));
}

/** Turning off needs no question. */
export async function turnOff({ path, hash, title }: Automation): Promise<void> {
  const { client } = useWorkspace.getState();
  if (!client) return;
  show(path, { on: false, changed: false, next: null });
  try {
    await client.automationSwitch(path, hash, false);
    say(`Turned off “${title}”`);
  } catch (err) {
    said(`Could not turn off “${title}”`)(err);
  }
  await loadAutomations();
}

/** Runs it now, whether or not it is on. */
export async function runNow({ path, title }: Pick<Automation, "path" | "title">): Promise<void> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return;
  try {
    const run = await client.automationRun(path);
    const look = { label: "Look", run: () => openAutomation(path) };
    if (run.state === "waiting") toast(`“${title}” is done and waits for your look`, look);
    else if (run.state === "nothing") toast(`“${title}” had nothing to change`);
    else if (run.state === "failed") toast(`“${title}” failed: ${run.problem ?? "no reason was given"}`, "failed");
    else toast(run.state === "applied" ? `“${title}” is done` : `“${title}” is running`, look);
  } catch (err) {
    said(`Could not run “${title}”`)(err);
  }
  await loadAutomations();
}

/** Whether all it wrote can go back as one step. */
export const canUndo = (run: Run): boolean => run.state === "applied" && run.wrote.length > 0 && !!run.after;

/** Takes back all a run wrote, or, when a file changed since, none of it, with the reason. */
export async function undoRun(run: Run): Promise<void> {
  const { toast } = useWorkspace.getState();
  try {
    await undoCommitted(run.after, { said: `Took back what “${run.title}” changed` })?.run((words) => toast(words));
  } catch (err) {
    said(`Could not take back what “${run.title}” changed`)(err);
  }
}

export async function stopRun(run: Pick<Run, "id" | "title">): Promise<void> {
  await useWorkspace.getState().client?.automationStop(run.id).catch(said(`Could not stop “${run.title}”`));
  await loadAutomations();
}

/** Moves the file to the trash; Undo brings it back, turned off. */
export async function trashAutomation({ path, title }: Pick<Automation, "path" | "title">): Promise<boolean> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return false;
  try {
    await client.automationTrash(path);
  } catch (err) {
    said(`Could not move “${title}” to the trash`)(err);
    return false;
  }
  toast(`Moved “${title}” to the trash`, {
    label: "Undo",
    run: async () => {
      // The newest one from this place.
      const gone = (await client.listTrash()).filter((item) => item.original === path).sort((a, b) => b.when.localeCompare(a.when))[0];
      if (!gone) return false;
      await client.restore(gone.trashed);
      await loadAutomations();
      return true;
    },
  });
  await loadAutomations();
  return true;
}
