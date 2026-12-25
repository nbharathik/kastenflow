// How a project stands, in one sentence: written as a plain line under
// "Updates" on its page, one change with one Undo.

import { dayFrom, nearDay } from "../../../../lib/dates";
import type { ProjectStanding } from "../../../../lib/vault/project-types";
import type { NoteFile } from "../../../../lib/vault/types";
import { splitFrontmatter } from "../../../pages/markdown/frontmatter";
import { flushPath, takeIn, track } from "../../../workspace/page/open-page";
import { useWorkspace } from "../../../workspace/store";
import { undoCommitted, type Say } from "../../../workspace/undo";

export type StandingState = NonNullable<ProjectStanding["state"]>;
export const STANDING_STATES: readonly StandingState[] = ["On track", "At risk", "Stuck"];

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The newest sentence in one line, for a tooltip: "At risk: the reviewers are late (Yesterday)". */
export function standingLine(standing: ProjectStanding | null | undefined, today = dayFrom(0)): string {
  if (!standing) return "";
  const text = [standing.state, standing.text.trim()].filter(Boolean).join(": ");
  return standing.day ? `${text} (${nearDay(standing.day, today)})` : text;
}

function landed(note: NoteFile): void {
  useWorkspace.getState().noteChanged(note.meta);
  takeIn(note);
}

/** For a vault without history, where there is no commit to take back: the page as it was, while nothing else was written on it. */
async function putBack(before: NoteFile, after: NoteFile, say: Say): Promise<boolean> {
  const { client } = useWorkspace.getState();
  if (!client) return false;
  const path = after.meta.path;
  try {
    await flushPath(path);
    const now = await client.read(path);
    const saved = now.hash === after.hash ? await client.saveBody(path, splitFrontmatter(before.text).body, now.hash) : null;
    if (!saved || saved.status === "conflict") {
      say("The page changed since; open it to take the sentence away", "failed");
      return false;
    }
    // The state went into the page's health with it, and goes back with it.
    const was = before.meta.props.health ?? null;
    landed(was === (saved.note.meta.props.health ?? null) ? saved.note : await client.updateProps(path, { health: was }));
    return true;
  } catch (err) {
    say(message(err), "failed");
    return false;
  }
}

/** Takes the page in as it is on disk now. */
async function readAgain(path: string): Promise<void> {
  const note = await useWorkspace.getState().client?.read(path);
  if (note) landed(note);
}

/** Writes the sentence under "Updates" on the project's page, with today's day. False when it was refused, which is said. */
export async function saveStanding(project: { path: string; title: string }, state: StandingState, sentence: string, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  const text = sentence.replace(/\s+/g, " ").trim();
  const { client } = useWorkspace.getState();
  if (!client || !text) return false;
  return track(
    (async () => {
      try {
        await flushPath(project.path);
        const before = await client.read(project.path);
        const { note, commit } = await client.projectStanding(project.path, { state, text }, dayFrom(0));
        landed(note);
        const did = `“${project.title}” is ${state.toLowerCase()}`;
        if (commit) say(did, undoCommitted(commit, { then: () => readAgain(project.path) }));
        else if (note.hash === before.hash) say("The project's page says that already");
        else say(did, { label: "Undo", run: (tell) => putBack(before, note, tell), again: (tell) => saveStanding(project, state, text, tell) });
        return true;
      } catch (err) {
        say(message(err), "failed");
        return false;
      }
    })(),
  );
}
