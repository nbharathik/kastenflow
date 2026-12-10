// Opens a page the way a sidebar click does and waits until it is painted.

import { useWorkspace } from "../../features/workspace/store";
import { onMark } from "../../lib/trace";
import { longTasks } from "./measure";
import { marksBetween, type Run } from "./report";

/** The page the harness last opened, and the time that page loaded (a `loaded` mark for it with no later `wanted`). */
let shown: string | null = null;
onMark((name, markPath) => {
  if (name === "open:wanted") shown = null;
  else if (name === "open:loaded" && markPath) shown = markPath;
});

/** Opening the page that is already open draws nothing new, so the harness first goes Home and lets it settle. */
async function leaveIfOpen(path: string): Promise<void> {
  if (shown !== path) return;
  goHome();
  shown = null;
  await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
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

/** One open as a run: its time, its marks and the long tasks while it lasted. */
export async function timedOpen(path: string): Promise<Run> {
  const tasks = longTasks();
  tasks.start();
  const from = performance.now();
  try {
    const ms = await openAndWait(path);
    return { ms, marks: marksBetween(from, performance.now()), longTasks: tasks.stop() };
  } catch (error) {
    tasks.stop();
    throw error;
  }
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Goes to the home view, which closes the open page. */
export function goHome(): void {
  useWorkspace.getState().go({ view: "home" });
}
