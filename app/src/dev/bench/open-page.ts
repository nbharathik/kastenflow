// Opens a page the way a sidebar click does and waits until it is painted.

import { useWorkspace } from "../../features/workspace/store";
import { onMark } from "../../lib/trace";
import { longTasks } from "./measure";
import { marksBetween, type Run } from "./report";
import { watchPage } from "./watch-page";

/** Opening the page that is already open draws nothing new, so the harness first goes Home and lets it settle. */
async function leaveIfOpen(path: string): Promise<void> {
  if (useWorkspace.getState().place.path !== path) return;
  goHome();
  await sleep(300);
}

/** The editor's marks carry no path, so `open:painted` is the first one after `open:loaded` for this path. Resolves with ms from `open:wanted`. */
export async function openAndWait(path: string, timeoutMs = 10_000): Promise<number> {
  await leaveIfOpen(path);
  return new Promise<number>((resolve, reject) => {
    let wanted = -1;
    let loaded = false;
    const stop = onMark((name, markPath, time) => {
      if (name === "open:wanted" && markPath === path) wanted = time;
      else if (name === "open:loaded" && markPath === path && wanted >= 0) loaded = true;
      else if (name === "open:painted" && loaded) {
        stop();
        clearTimeout(timer);
        resolve(time - wanted);
      }
    });
    const timer = setTimeout(() => {
      stop();
      reject(new Error(`${path} was not painted within ${timeoutMs} ms (is it already the open page?)`));
    }, timeoutMs);
    useWorkspace.getState().openPath(path);
  });
}

/** Late jumps (a foot that moves down, a picture that comes in) still belong to an opening. */
const AFTER_MS = 300;

/** One open as a run: its time, its marks, the long tasks while it lasted, and what was seen of the page. Another page is open before. */
export async function timedOpen(path: string): Promise<Run> {
  const watched = await watchPage();
  const tasks = longTasks();
  tasks.start();
  const from = performance.now();
  try {
    const ms = await openAndWait(path);
    const run: Run = { ms, marks: marksBetween(from, performance.now()), longTasks: tasks.stop() };
    await sleep(AFTER_MS);
    return { ...run, seen: watched.stop() };
  } catch (error) {
    tasks.stop();
    watched.stop();
    throw error;
  }
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Goes to the home view, which closes the open page. */
export function goHome(): void {
  useWorkspace.getState().go({ view: "home" });
}
