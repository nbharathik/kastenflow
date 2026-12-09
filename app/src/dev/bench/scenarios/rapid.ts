// Ten pages opened one after another at a hand's pace (30, 100, 200 and 400 ms
// apart), with typing waiting to be saved in the first. Only the last page
// should draw, and the typing must reach the file.

import { useWorkspace } from "../../../features/workspace/store";
import { nextMark, onMark, type TraceName } from "../../../lib/trace";
import { openAndWait, sleep } from "../open-page";
import { otherPages } from "../pages";
import { environment, round, summarise, type Report, type Run } from "../report";

const GAPS = [30, 100, 200, 400];
const TYPED = " bench";

/** Types into the open page the way the keyboard does: the editor's own input path. */
function typeIntoPage(text: string): boolean {
  const editor = document.querySelector<HTMLElement>('.ProseMirror[contenteditable="true"]');
  if (!editor) return false;
  editor.focus();
  const selection = getSelection();
  if (selection) {
    selection.selectAllChildren(editor);
    selection.collapseToEnd();
  }
  return document.execCommand("insertText", false, text);
}

interface Event {
  name: TraceName;
  path: string | undefined;
  time: number;
}

/** Painted marks of a page that was no longer the one wanted. A painted mark has no path: its page is the last one loaded. */
function staleCount(events: readonly Event[], last: string): number {
  let stale = 0;
  let page: string | undefined;
  let newest: string | undefined;
  for (const e of events) {
    if (e.name === "open:wanted") newest = e.path;
    else if (e.name === "open:loaded") page = e.path;
    else if (e.name === "open:painted" && page !== undefined && page !== last && newest !== page) stale++;
  }
  return stale;
}

export async function rapid(): Promise<Report> {
  const pages = otherPages(11);
  const first = pages[0] ?? "";
  const rest = pages.slice(1);
  const last = rest[rest.length - 1] ?? "";
  const runs: Run[] = [];
  const gapsReport: Record<string, { lastToPainted: number; stale: number; typingSaved: boolean | null }> = {};
  const client = useWorkspace.getState().client;
  for (const gap of GAPS) {
    await openAndWait(first);
    const saved = nextMark("save:written", { timeoutMs: 20_000 }).then(() => true, () => false);
    // Each run adds its own marker, so an earlier run's save cannot pass for this one.
    const text = `${TYPED}${gap}`;
    const typed = typeIntoPage(text);
    const events: Event[] = [];
    const stop = onMark((name, path, time) => events.push({ name, path, time }));
    for (const path of rest.slice(0, -1)) {
      useWorkspace.getState().openPath(path);
      await sleep(gap);
    }
    const ms = await openAndWait(last);
    stop();
    await sleep(300);
    const wrote = typed ? await saved : null;
    let typingSaved: boolean | null = null;
    if (client && typed) typingSaved = wrote ? (await client.read(first)).text.includes(text.trim()) : false;
    gapsReport[`${gap}ms`] = { lastToPainted: round(ms), stale: staleCount(events, last), typingSaved };
    runs.push({ ms, marks: [] });
  }
  return summarise("rapid", environment(), runs, { gaps: gapsReport });
}
