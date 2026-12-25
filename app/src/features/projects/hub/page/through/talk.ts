// Going through the active projects, as plain steps: which project and which
// question is up, and what was answered. Pure, unit tested.

import type { Happened } from "../../../../../lib/vault/happened-types";
import type { ProjectStatus } from "../../../../../lib/vault/project-types";

export type Question = "active" | "step" | "day" | "word";
export const QUESTIONS: readonly Question[] = ["active", "step", "day", "word"];

/** What was answered for one project; nothing stands for "left as it was". */
export interface Answers {
  status?: ProjectStatus;
  /** Steps added and ticked. */
  steps: number;
  ticked: number;
  day?: string | null;
  word?: boolean;
  /** It was gone through to its end. */
  reviewed?: boolean;
}
export const NO_ANSWERS: Answers = { steps: 0, ticked: 0 };

export interface Talk {
  /** The projects as they were when it began: one that is paused on the way keeps its place. */
  folders: readonly string[];
  at: number;
  question: Question;
  answers: Readonly<Record<string, Answers>>;
}

export const begin = (folders: readonly string[]): Talk => ({ folders, at: 0, question: "active", answers: {} });
export const isOver = (talk: Talk): boolean => talk.at >= talk.folders.length;

/** Writes what was answered for `folder`. */
export function answer(talk: Talk, folder: string, change: (had: Answers) => Partial<Answers>): Talk {
  const had = talk.answers[folder] ?? NO_ANSWERS;
  return { ...talk, answers: { ...talk.answers, [folder]: { ...had, ...change(had) } } };
}

/** The question after this one; null after the last. */
export const after = (question: Question): Question | null => QUESTIONS[QUESTIONS.indexOf(question) + 1] ?? null;

export const onward = (talk: Talk): Talk => ({ ...talk, at: Math.min(talk.at + 1, talk.folders.length), question: "active" });
export const back = (talk: Talk): Talk => ({ ...talk, at: Math.max(0, talk.at - 1), question: "active" });

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** The few lines at the end. */
export function summaryOf(talk: Talk): string[] {
  const all = Object.values(talk.answers);
  const sum = (of: (a: Answers) => number) => all.reduce((n, a) => n + of(a), 0);
  const reviewed = sum((a) => Number(a.reviewed === true));
  const lines: [number, string][] = [
    [sum((a) => Number(a.status === "Paused")), "paused"],
    [sum((a) => Number(a.status === "Done")), "done"],
  ];
  const said = [reviewed === 0 ? "None marked as reviewed" : `${count(reviewed, "project")} reviewed`];
  for (const [n, word] of lines) if (n > 0) said.push(`${n} ${word}`);
  const [steps, ticked, days, words] = [sum((a) => a.steps), sum((a) => a.ticked), sum((a) => Number(a.day !== undefined)), sum((a) => Number(a.word === true))];
  if (ticked > 0) said.push(`${count(ticked, "step")} ticked`);
  if (steps > 0) said.push(`${count(steps, "step")} added`);
  if (days > 0) said.push(`${count(days, "deadline")} changed`);
  if (words > 0) said.push(`${count(words, "sentence")} written`);
  return said;
}

/** What happened since the last review, in one line. */
export function happenedLine(happened: Happened): string {
  const parts = [
    happened.done.length > 0 && `${count(happened.done.length, "to-do")} done`,
    happened.written.length > 0 && `${happened.written.length} new`,
    happened.changed.length > 0 && `${happened.changed.length} changed`,
  ].filter((part) => part !== false);
  return parts.length > 0 ? parts.join(", ") : "Nothing changed";
}
