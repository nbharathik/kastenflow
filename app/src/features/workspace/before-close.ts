// What still works is asked about before the app goes, as it ends with it. A
// tab closes without a question: what runs in it goes on, and its own view
// lists it. The question is CloseQuestion.tsx.

import { create } from "zustand";

/** One question: what still works, what closing does to it, and the button. */
export interface Question {
  title: string;
  text: string;
  confirm: string;
}

/** What has to be asked before the app goes; null when nothing has. */
export type AtWork = () => Promise<Question | null>;

const all = new Set<AtWork>();

/** Adds one that may have something at work; returns how to take it away. */
export function askBeforeLeaving(atWork: AtWork): () => void {
  all.add(atWork);
  return () => void all.delete(atWork);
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

/** What is to be asked now. One that could not look has nothing to say. */
const questions = async (): Promise<Question[]> => (await Promise.all([...all].map((atWork) => atWork().catch(() => null)))).filter((one) => one !== null);

/** Whether something works that the app's going would stop. */
export const somethingWorks = async (): Promise<boolean> => (await questions()).length > 0;

/** Asks about everything at work before the app goes; true when it may. */
export async function mayLeave(): Promise<boolean> {
  for (const question of await questions()) if (!(await put(question))) return false;
  return true;
}
