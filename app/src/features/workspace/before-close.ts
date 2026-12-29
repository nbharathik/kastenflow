// Whoever has something at work in a tab is asked before it closes: with its
// tab, its pane, or the whole window. With nothing at work a tab closes at
// once, as it always did. The question is CloseQuestion.tsx.

import { create } from "zustand";

import type { Tab } from "./layout";

/** One question: what still works, what closing does to it, and the button. */
export interface Question {
  title: string;
  text: string;
  confirm: string;
}

/** The tabs that would close, or all there is as the window goes. */
export type Closing = readonly Tab[] | "all";

export interface CloseGuard {
  /** What has to be asked first; null, or a promise of it, when nothing has. */
  ask(closing: Closing): Promise<Question | null> | null;
  /** The person said yes, or nothing was asked: these close now. */
  agreed(closing: Closing): void;
}

const guards = new Set<CloseGuard>();

/** Adds a guard; returns how to take it away. */
export function beforeClose(guard: CloseGuard): () => void {
  guards.add(guard);
  return () => void guards.delete(guard);
}

interface Asked extends Question {
  answer(yes: boolean): void;
}

export const useCloseQuestion = create<{ asked: Asked | null }>(() => ({ asked: null }));

/** Asks the person; one question at a time, and a second one is a no to the first. */
function put(question: Question): Promise<boolean> {
  useCloseQuestion.getState().asked?.answer(false);
  return new Promise((done) => {
    const answer = (yes: boolean) => {
      useCloseQuestion.setState({ asked: null });
      done(yes);
    };
    useCloseQuestion.setState({ asked: { ...question, answer } });
  });
}

/** What the guards have to ask, asked one after the other. */
async function allSaidYes(waiting: readonly Promise<Question | null>[]): Promise<boolean> {
  for (const one of waiting) {
    // A guard that could not look has nothing to say.
    const question = await one.catch(() => null);
    if (question && !(await put(question))) return false;
  }
  return true;
}

const waitingFor = (closing: Closing) => [...guards].flatMap((guard) => guard.ask(closing) ?? []);

/** Tabs asked to close in one go ("Close other tabs") share one question. */
let gathering: { tabs: Tab[]; closes: (() => void)[] } | null = null;

/** Runs `close` for `tabs`: at once when nothing works in them, else after a yes. */
export function closeAfterAsking(tabs: readonly Tab[], close: () => void): void {
  if (tabs.length === 0 || waitingFor(tabs).length === 0) {
    for (const guard of guards) guard.agreed(tabs);
    return close();
  }
  if (gathering) {
    gathering.tabs.push(...tabs);
    gathering.closes.push(close);
    return;
  }
  const mine = { tabs: [...tabs], closes: [close] };
  gathering = mine;
  queueMicrotask(async () => {
    gathering = null;
    if (!(await allSaidYes(waitingFor(mine.tabs)))) return;
    for (const guard of guards) guard.agreed(mine.tabs);
    for (const one of mine.closes) one();
  });
}

/** Whether something works that the window's going would stop. */
export async function somethingWorks(): Promise<boolean> {
  const questions = await Promise.all(waitingFor("all").map((one) => one.catch(() => null)));
  return questions.some((one) => one !== null);
}

/** Asks about everything at work before the window goes; true when it may. */
export const mayLeave = (): Promise<boolean> => allSaidYes(waitingFor("all"));
