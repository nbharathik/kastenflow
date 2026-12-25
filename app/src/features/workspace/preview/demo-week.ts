// A week of ordinary work in the dev vault's samples, for looking at the
// reviews with something in them (`?samples=dev&week`). It goes through the
// preview's own ops with the clock set back, so History shows it as well.
// Loaded only when the address asks for it.

import { addDays, dateOf, isoDay } from "../../../lib/dates";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { tasksIn } from "../tasks";
import type { MemoryVault } from "./memory-vault";

/** A clock that can be set to a moment, and runs with the real one otherwise. */
export class SetClock {
  private at: number | null = null;
  now = (): number => this.at ?? Date.now();
  set(at: number | null): void {
    this.at = at;
  }
}

const STUDY = "note-taking-study";
const STUDY_PAGE = `projects/${STUDY}/_project.md`;

export async function liveAWeek(vault: MemoryVault, clock: SetClock): Promise<void> {
  const today = isoDay(new Date());
  // Never later than now: the last day of the week is today, and it may be early.
  const at = (daysAgo: number, hour: number, minute = 0) => {
    const day = dateOf(addDays(today, -daysAgo));
    clock.set(Math.min(new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute).getTime(), Date.now()));
    return isoDay(new Date(clock.now()));
  };
  const write = async (kind: "page" | "card", title: string, body: string, date: string, project: string | null = null) => vault.create({ kind, title, date, project, body });
  const tick = async (path: string, words: string) => {
    const note = await vault.read(path);
    const task = tasksIn(splitFrontmatter(note.text).body).find((t) => !t.done && t.text.includes(words));
    if (task) await vault.setTask(path, task.line, true, note.hash);
  };

  try {
    await write("page", "Ideas for the survey", "Ask what people searched for last.", at(9, 16, 20));
    await vault.journalAppend(at(6, 9, 5), "Planned the week: the method section first, then the survey.");
    await write("page", "Interview guide", "Five open questions about the last note you looked for and could not find.\n\n- [ ] Try it with two colleagues\n- [ ] Cut it to twenty minutes\n", at(5, 10, 40), STUDY);
    at(4, 11, 15);
    await tick(STUDY_PAGE, "Write the method section");
    await vault.journalAppend(at(3, 17, 30), "The method section stands. The interviews begin next week.");
    const day = at(2, 14, 10);
    await vault.agentCreate({ session: "demo-week", client: "claude-code" }, { kind: "page", title: "What the first interviews say", date: day, project: STUDY }, "Three of four people search by a word they remember, and give up after two tries.");
    at(1, 9, 45);
    await tick(`projects/${STUDY}/pages/interview-guide.md`, "Try it with two");
    await vault.setProjectState(STUDY_PAGE, { status: "Active", health: "On track" });
    await vault.journalAppend(at(0, 8, 30), "Read the interviews again before the report.");
  } finally {
    clock.set(null);
  }
}
