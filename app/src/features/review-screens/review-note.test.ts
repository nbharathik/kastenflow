import { beforeEach, describe, expect, it } from "vitest";

import { addDays, dayFrom, longDay, shortDay } from "../../lib/dates";
import type { ProjectSummary } from "../../lib/vault/project-types";
import type { Happened, NoteMeta, TaskRow } from "../../lib/vault/types";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { derive } from "../workspace/store-layout";
import { useWorkspace } from "../workspace/store";
import { initialLayout } from "../workspace/tabs";
import { assembleReview, periodOf, periodWords } from "./assemble";
import { happenedPage as page, happenedTodo as todo, nothingHappened } from "./happened-fixture";
import { saveProjectReview } from "./project/pieces";
import { refOfNote } from "./project/refs";
import { reviewMarkdown, reviewTitle, saveReviewAsNote, withoutMarks, type NoteParts } from "./review-note";
import { currentReview, useReviewPrefs } from "./review-prefs";
import { aheadGroups, happenedGroups, keptOf, openGroups } from "./rows";

const TODAY = dayFrom(0);
const MON = addDays(TODAY, -4);
const TUE = addDays(TODAY, -3);

const TASK_TAG = "name: task\ncolor: green\nproperties:\n  - {key: status, type: select, options: [Todo, Doing, Done]}\n  - {key: due, type: date}\n";
const plain = (title: string, over = "") => `---\ntitle: ${title}\ntype: page\n${over}---\nBody.\n`;

const SEED = {
  "tags/task.yaml": TASK_TAG,
  "projects/kiln/_project.md": `---\ntitle: Kiln\ntype: project\nprops:\n  last_review: ${addDays(TODAY, -9)}\n  review_after: ${addDays(TODAY, -2)}\n---\nThe kiln project.\n`,
  "inbox/a.md": `---\ntitle: Kiln notes\ntype: card\ncreated: ${addDays(TODAY, -1)}T09:00:00\n---\nBody.\n`,
  "inbox/b.md": `---\ntitle: Glaze recipe\ntype: card\ncreated: ${addDays(TODAY, -1)}T09:00:00\n---\nBody.\n`,
  "library/plans.md": `---\ntitle: Plans\ntype: page\n---\n- [ ] Call the mason @${addDays(TODAY, -3)}\n`,
  "library/fire.md": plain("Fire the tile", `tags: [task]\nprops:\n  status: Todo\n  due: ${TODAY}\n`),
  "library/clay.md": plain("Pick the clay", `tags: [decision]\ncreated: ${addDays(TODAY, -1)}T09:00:00\n`),
  "library/mixed.md": plain("Mixed the glaze"),
  "library/half.md": plain("Half a thought"),
  [`journal/${MON.slice(0, 4)}/${MON}.md`]: `---\ntitle: "${MON}"\ntype: journal\n---\nA day.\n`,
};

let vault: MemoryVault;
let notes: NoteMeta[];

const row: TaskRow = { path: "library/plans.md", title: "Plans", icon: null, line: 0, done: false, text: `Call the mason @${addDays(TODAY, -3)}`, due: addDays(TODAY, -3), at: null };
const project: ProjectSummary = {
  path: "projects/kiln/_project.md",
  folder: "kiln",
  id: null,
  title: "Kiln",
  icon: null,
  summary: null,
  archived: false,
  status: "Active",
  health: null,
  nextAction: null,
  lastReview: null,
  reviewAfter: addDays(TODAY, -2),
  reviewDue: true,
  tasks: { open: 0, done: 0, overdue: 0 },
  checklist: { open: 0, done: 0, overdue: 0 },
  latest: null,
  lastUpdate: null,
  notes: 0,
  boards: 0,
  decks: 0,
  diagrams: 0,
};

const week = (): Happened => ({
  ...nothingHappened(addDays(TODAY, -6), TODAY),
  written: [page("library/clay.md", "Pick the clay", TUE), page("boards/map.canvas", "Map of the shed", MON, { kind: "board" })],
  changed: [page("library/plans.md", "Plans", TUE, { by: "both", agents: ["claude-code"] }), page("library/fire.md", "Fire the tile", MON, { what: "properties" }), page("library/half.md", "Half a thought", MON, { what: "moved", by: "agent", agents: ["codex"] })],
  journal: [page(`journal/${MON.slice(0, 4)}/${MON}.md`, MON, MON, { kind: "journal" })],
  done: [todo(`Order glaze @${MON}`, "library/plans.md", "Plans", TUE, { agent: "claude-code" }), todo("Mixed the glaze", "library/mixed.md", "Mixed the glaze", MON, { task: true })],
  projects: [{ folder: "kiln", path: "projects/kiln/_project.md", title: "Kiln", icon: null, written: 2, changed: 1, done: 1, moves: ["Status: Active to Paused"] }],
  agents: [{ client: "claude-code", paths: ["library/plans.md", "library/clay.md"], done: 1 }],
  begun: [page("library/half.md", "Half a thought", MON, { words: 4 })],
});

beforeEach(async () => {
  localStorage.clear();
  useReviewPrefs.setState({ saved: {} });
  vault = new MemoryVault(SEED);
  notes = await vault.list();
  useWorkspace.setState({ client: vault, ready: true, notes, ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
});

const weekly = periodOf("weekly", TODAY);
const groups = () => {
  const review = assembleReview({ period: weekly, notes, tasks: [row], projects: [project] });
  return [...happenedGroups(week(), review, weekly), ...aheadGroups(review, weekly, true), ...openGroups(week(), review, TODAY)];
};
const text = (over: Partial<NoteParts> = {}) => reviewMarkdown({ period: weekly, groups: groups(), answers: [], summary: null, ...over }, notes);

describe("a review as Markdown", () => {
  it("says the whole week, line by line", () => {
    const answers = [
      { question: "What went well?", text: "The glaze held.\n" },
      { question: "What is stuck?", text: "  " },
    ];
    expect(text({ answers, summary: "A good week." }).split("\n")).toEqual([
      `Weekly review for ${periodWords(weekly)}.`,
      "",
      "## Summary",
      "",
      "A good week.",
      "",
      "## What went well?",
      "",
      "The glaze held.",
      "",
      "## Written (2)",
      "",
      `- [[Pick the clay]], ${shortDay(TUE)}`,
      `- Map of the shed, ${shortDay(MON)}`,
      "",
      "## Changed (3)",
      "",
      `- [[Plans]], by you and claude-code, ${shortDay(TUE)}`,
      `- [[Fire the tile]], properties, ${shortDay(MON)}`,
      `- [[Half a thought]], moved, by codex, ${shortDay(MON)}`,
      "",
      "## Journal (1)",
      "",
      `- [[journal/${MON.slice(0, 4)}/${MON}|${longDay(MON)}]]`,
      "",
      "## Done (2)",
      "",
      `- Ticked “Order glaze” in [[Plans]], by claude-code, ${shortDay(TUE)}`,
      `- Finished [[Mixed the glaze]], ${shortDay(MON)}`,
      "",
      "## Projects (1)",
      "",
      "- [[Kiln]]: 2 written, 1 changed, 1 done. Status: Active to Paused",
      "",
      "## Agents (1)",
      "",
      "- claude-code: [[Plans]], [[Pick the clay]], 1 done",
      "",
      "## Due in the next 7 days (1)",
      "",
      `- [[Fire the tile]], due ${shortDay(TODAY)}`,
      "",
      "## Decisions (1)",
      "",
      "- [[Pick the clay]]",
      "",
      "## Open ends",
      "",
      `- Call the mason, due ${shortDay(TUE)}, in [[Plans]]`,
      "- 2 notes wait in the Inbox",
      "- [[Half a thought]], begun and left",
      `- [[Kiln]], review was due ${shortDay(addDays(TODAY, -2))}`,
      "",
    ]);
  });

  it("leaves out the rows that were not kept, and a section with none left", () => {
    const out = ["changed:library/plans.md", "journal:" + week().journal[0]!.path, "inbox:count"];
    const left = text({ groups: keptOf(groups(), out) });
    expect(left).toContain("## Changed (2)");
    expect(left).not.toContain("- [[Plans]], by");
    expect(left).not.toContain("## Journal");
    expect(left).not.toContain("wait in the Inbox");
    expect(left).toContain("## Written (2)");
  });

  it("writes no to-do line and no day mark, whoever wrote the words", () => {
    const wild = `- [ ] Call Ann @2026-10-02\n> 1. [x] [ ] twice\n[[2026-10-03]] and [[2026-10-04|that day]] and 📅 2026-10-05\n- [ ]\n- [a link](x)`;
    const made = text({ summary: wild, answers: [{ question: "What is stuck?", text: wild }] });
    expect(made).not.toMatch(/(?:[-*+]|\d[.)])\s+\[[ xX]\]/);
    expect(made).not.toMatch(/(?:@|📅\s*|\[\[)\d{4}-\d{2}-\d{2}/u);
    expect(withoutMarks(wild)).toBe("- Call Ann 2026-10-02\n> 1. twice\n2026-10-03 and that day and 2026-10-05\n- \n- [a link](x)");
  });

  it("says so for a quiet day", () => {
    expect(text({ period: periodOf("daily", TODAY), groups: [] })).toBe(`Daily review for ${longDay(TODAY)}.\n\nNothing needed attention.\n`);
  });

  it("names a review by its kind and last day, or its project, and keeps the name free", () => {
    expect(reviewTitle(periodOf("weekly", "2026-10-11"), [])).toBe("Weekly review 2026-10-11");
    expect(reviewTitle(periodOf("daily", "2026-10-11"), [{ title: "Daily review 2026-10-11" }])).toBe("Daily review 2026-10-11 (2)");
    expect(reviewTitle({ kind: "project", from: "2026-10-01", to: "2026-10-11", today: "2026-10-11" }, [], "Kiln")).toBe("Review of Kiln 2026-10-11");
  });
});

const settle = () => new Promise((r) => setTimeout(r, 30));

describe("saving a review as a note", () => {
  const save = () => saveReviewAsNote(text(), { ...weekly, kind: "weekly" });

  it("makes one ordinary page, tagged review, opens it, and marks the review done", async () => {
    const before = await vault.list();
    const todos = (await vault.tasks()).length;
    expect(await save()).not.toBeNull();
    const after = await vault.list();
    const made = after.filter((n) => n.title.startsWith("Weekly review"));
    expect(after.length).toBe(before.length + 1);
    expect(made[0]).toMatchObject({ kind: "page", tags: ["review"], project: null });
    expect((await vault.read(made[0]!.path)).text).toContain("## Open ends");
    expect((await vault.tasks()).length).toBe(todos);
    expect((await vault.dayMentions(addDays(TODAY, -40), addDays(TODAY, 40))).filter((m) => m.path === made[0]!.path)).toEqual([]);
    expect(useWorkspace.getState().place).toMatchObject({ view: "page", path: made[0]!.path });
    expect(currentReview().last).toEqual({ weekly: TODAY, daily: null });
    expect(useWorkspace.getState().toasts.at(-1)!.text).toBe("Saved the weekly review as a note");
  });

  it("is undone from the notice: the note goes to the trash and the mark goes back", async () => {
    useReviewPrefs.getState().set("Browser preview", { last: { daily: null, weekly: "2026-09-27" } });
    await save();
    expect(currentReview().last.weekly).toBe(TODAY);
    useWorkspace.getState().toasts.at(-1)!.action!.run();
    await settle();
    expect((await vault.list()).some((n) => n.title.startsWith("Weekly review"))).toBe(false);
    expect(currentReview().last.weekly).toBe("2026-09-27");
  });

  it("puts a project's review into the project and marks it reviewed, and one Undo takes both back", async () => {
    const props = async () => (await vault.read("projects/kiln/_project.md")).meta.props;
    const kiln = refOfNote(notes.find((n) => n.kind === "project")!);
    expect(await saveProjectReview(kiln, "Review of Kiln", "Words.\n", "week")).toBe(true);
    expect((await vault.list()).find((n) => n.title === "Review of Kiln")).toMatchObject({ project: "kiln", tags: ["review"] });
    expect(await props()).toMatchObject({ last_review: TODAY, review_after: addDays(TODAY, 7) });
    useWorkspace.getState().toasts.at(-1)!.action!.run();
    await settle();
    expect((await vault.list()).some((n) => n.title === "Review of Kiln")).toBe(false);
    expect(await props()).toMatchObject({ last_review: addDays(TODAY, -9), review_after: addDays(TODAY, -2) });
  });
});
