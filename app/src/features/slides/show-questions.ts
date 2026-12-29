// The questions people asked during a talk, written down after it: a page of the deck's project, "Questions: <deck>", with a part for each
// talk. Under each question is the slide it was asked at, and under them how long each slide was up. The page is made the first time.

import type { ShowReport } from "@kasten-slides/react";

import type { NoteMeta } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { projectOf } from "./deck-notes";

export const QUESTIONS_TAG = "deck-questions";

const titleOf = (deck: string) => `Questions: ${deck.trim() || "Untitled presentation"}`;

const two = (n: number) => String(n).padStart(2, "0");
const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${two(Math.floor(ms / 1000) % 60)}`;

/** One talk, as a part of the page. What was typed is one line each, so it stays one item whatever is in it. */
export function talkPart(report: ShowReport): string {
  const day = new Date(report.from);
  const when = `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())} ${two(day.getHours())}:${two(day.getMinutes())}`;
  const line = (text: string) => text.replace(/\s+/g, " ").trim();
  const questions = report.questions.map(({ text, slide }) => `- [ ] ${line(text)}${slide ? `\n  - Slide ${line(slide)}` : ""}`);
  const times = report.slides.map(({ name, ms }) => `| ${line(name).replaceAll("|", "\\|")} | ${clock(ms)} |`);
  return [`## Talk on ${when}`, "", ...questions, "", ...(times.length > 0 ? [`The talk took ${clock(report.to - report.from)}.`, "", "| Slide | Time |", "| --- | --- |", ...times, ""] : [])].join("\n");
}

const findPage = (deckPath: string, title: string, notes: readonly NoteMeta[]): NoteMeta | undefined =>
  notes.find((note) => (note.tags ?? []).includes(QUESTIONS_TAG) && note.title === title && projectOf(note.path) === projectOf(deckPath));

/** Writes them down; throws when it could not, so that they are kept for the next time. Resolves to the page's title. */
export async function writeQuestions(deckPath: string, report: ShowReport): Promise<string> {
  const workspace = useWorkspace.getState();
  const title = titleOf(report.title);
  const page = findPage(deckPath, title, workspace.notes);
  if (page) {
    if (!workspace.client) throw new Error("no vault is open");
    await workspace.client.append(page.path, `\n${talkPart(report)}`);
    return title;
  }
  const made = await workspace.create({ kind: "page", title, project: projectOf(deckPath), tags: [QUESTIONS_TAG], body: talkPart(report) }, false);
  if (!made) throw new Error("the page was not made");
  return title;
}
