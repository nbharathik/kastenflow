// What was running when the window last stopped answering. A sealed frame can share its thread with the app, and then a program that
// holds the frame holds the app, and the person has to close it by force. A small worker beside the window is told which programs run;
// when the window goes silent it writes them down, and those wait for a click the next time they are to start.

import { forgetRunning, wasNoted } from "./hang-store";

/** A short name for a program. */
export function markOf(code: string): string {
  let [a, b] = [5381, 52711];
  for (let i = 0; i < code.length; i++) {
    const c = code.charCodeAt(i);
    a = ((a * 33) ^ c) >>> 0;
    b = ((b * 31) ^ c) >>> 0;
  }
  return `${a.toString(36)}${b.toString(36)}`;
}

let worker: Worker | null | undefined;
const beside = (): Worker | null => {
  if (worker === undefined) {
    try {
      worker = new Worker(new URL("./hang.worker.ts", import.meta.url), { type: "module" });
      worker.onerror = () => (worker = null);
    } catch {
      worker = null;
    }
  }
  return worker;
};

const running = new Map<string, number>();
const tell = (): void => beside()?.postMessage([...running.keys()]);

/** Says of one program when it runs and when it is done. */
export function watchFor(code: string): { runs(on: boolean): void } {
  const mark = markOf(code);
  let on = false;
  return {
    runs(next) {
      if (next !== on) {
        on = next;
        const count = (running.get(mark) ?? 0) + (on ? 1 : -1);
        if (count > 0) running.set(mark, count);
        else running.delete(mark);
      } else if (!on) return;
      tell();
    },
  };
}

/** Whether this program was running when a window last stopped answering. */
export const wasRunning = (code: string): Promise<boolean> => wasNoted(markOf(code));
/** A person started it all the same: it is trusted again. */
export const forgive = (code: string): Promise<void> => forgetRunning([markOf(code)]);
