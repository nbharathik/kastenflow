// A full week as the vault tells it, for the tests of the reviews.

import type { Happened, HappenedPage, HappenedTodo } from "../../lib/vault/types";

export const happenedPage = (path: string, title: string, day: string, over: Partial<HappenedPage> = {}): HappenedPage => ({
  path,
  title,
  icon: null,
  kind: "page",
  project: null,
  at: Date.parse(`${day}T10:00:00`),
  day,
  by: "you",
  agents: [],
  commit: `c-${path}`,
  what: "text",
  words: 120,
  ...over,
});

export const happenedTodo = (text: string, path: string, title: string, day: string, over: Partial<HappenedTodo> = {}): HappenedTodo => ({
  text,
  path,
  title,
  project: null,
  day,
  at: Date.parse(`${day}T11:00:00`),
  agent: null,
  commit: `t-${text}`,
  task: false,
  ...over,
});

export const nothingHappened = (from: string, to: string): Happened => ({ from, to, project: null, written: [], changed: [], journal: [], done: [], projects: [], agents: [], begun: [], trashed: 0, history: true });
