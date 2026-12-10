// Opening pages one click after another: a page opens at once and the latest click wins. Clicks
// that come inside one frame are one open of the last, a page clicked past is never shown after a
// newer click, the page that is left still writes everything typed, and a click after a pause
// opens at once. The numbers printed are the measurement (reads, editor builds and the time from
// the last click to its page being there).

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PageEditorProps } from "../../pages/editor/PageEditor";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { NotePage } from "./NotePage";
import { writeUnsavedNow } from "./unsaved";

const seen = vi.hoisted(() => ({ builds: [] as string[], shown: [] as string[], onChange: undefined as undefined | ((body: string) => void) }));

vi.mock("../../pages/editor/PageEditor", () => ({
  PageEditor: (props: PageEditorProps) => {
    seen.onChange = props.onChange;
    seen.shown.push(props.body.trim());
    // The real editor is built once per page shown, in an effect.
    useEffect(() => {
      seen.builds.push(props.body.trim());
    }, []);
    return <div data-testid="page-editor">{props.body}</div>;
  },
}));

const PATHS = Array.from({ length: 10 }, (_, i) => `library/page-${i}.md`);
const SEED = Object.fromEntries(PATHS.map((p, i) => [p, `---\nid: 01K5Y2WE1C0MEPAGE00000000${i}\ntitle: Page ${i}\n---\nText ${i}\n`]));
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A vault whose reads take a while, as the app's do over IPC, and that counts what the pages ask of it. */
class SlowVault extends MemoryVault {
  reads: string[] = [];
  marks = 0;
  backlinkCalls = 0;
  override async read(path: string) {
    this.reads.push(path);
    await sleep(15);
    return super.read(path);
  }
  override async agentMarks(path: string) {
    this.marks++;
    return super.agentMarks(path);
  }
  override async backlinks(path: string) {
    this.backlinkCalls++;
    return super.backlinks(path);
  }
}

let vault: SlowVault;

async function openFirst() {
  vault = new SlowVault(SEED);
  await useWorkspace.getState().connect({ client: vault });
  const view = render(<NotePage client={vault} path={PATHS[0]!} />);
  await screen.findByText("Text 0");
  // The first page's own marks and backlinks come a moment after it opens; the count starts after them.
  await act(() => sleep(350));
  vault.reads = [];
  vault.marks = 0;
  vault.backlinkCalls = 0;
  seen.builds = [];
  seen.shown = [];
  return view;
}

/** Clicks the pages after the first one, `gap` ms apart; returns the ms from the last click to its page being shown. */
async function clickThrough(view: ReturnType<typeof render>, paths: string[], gap: number): Promise<number> {
  for (const [i, path] of paths.entries()) {
    view.rerender(<NotePage client={vault} path={path} />);
    if (i < paths.length - 1 && gap > 0) await act(() => sleep(gap));
  }
  const last = performance.now();
  const n = PATHS.indexOf(paths[paths.length - 1]!);
  await waitFor(() => expect(screen.getByTestId("page-editor").textContent).toContain(`Text ${n}`), { timeout: 4000 });
  return Math.round(performance.now() - last);
}

/** The numbers of the pages shown, in order: a page clicked past must never come back after a newer one. */
const shownNumbers = () => seen.shown.map((text) => Number(text.replace("Text ", "")));

beforeEach(() => {
  localStorage.clear();
  seen.builds = [];
  seen.shown = [];
});
afterEach(() => {
  cleanup();
  writeUnsavedNow();
});

describe("opening pages in a row", () => {
  it("reads and builds only the page clicked last when the clicks come inside one frame", async () => {
    const view = await openFirst();
    const wait = await clickThrough(view, PATHS.slice(1), 0);
    await act(() => sleep(400));
    console.info(`[open-fast] 9 clicks in one frame: reads=${vault.reads.length} builds=${seen.builds.length} agentMarks=${vault.marks} backlinks=${vault.backlinkCalls} settle=${wait}ms`);
    expect(vault.reads).toEqual([PATHS[9]]);
    expect(seen.builds).toEqual(["Text 9"]);
    expect(vault.marks).toBe(1);
  }, 20_000);

  it("ends on the page clicked last, and never shows an older page after a newer click, at 30 ms between clicks", async () => {
    const view = await openFirst();
    const wait = await clickThrough(view, PATHS.slice(1), 30);
    await act(() => sleep(400));
    console.info(`[open-fast] 9 clicks 30 ms apart: reads=${vault.reads.length} builds=${seen.builds.length} agentMarks=${vault.marks} backlinks=${vault.backlinkCalls} settle=${wait}ms`);
    expect(seen.builds.at(-1)).toBe("Text 9");
    expect(screen.getByTestId("page-editor").textContent).toContain("Text 9");
    const numbers = shownNumbers();
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
    // The last page is there almost at once: no wait for the clicks to settle (it was 220 ms and more).
    expect(wait).toBeLessThan(150);
    // At most one page is set up per click, and none twice.
    expect(new Set(seen.builds).size).toBe(seen.builds.length);
  }, 20_000);

  it("does the same at the pace of a quick hand (200 ms between clicks): every page opens at once, the last one stays", async () => {
    const view = await openFirst();
    const wait = await clickThrough(view, PATHS.slice(1), 200);
    await act(() => sleep(400));
    console.info(`[open-fast] 9 clicks 200 ms apart: reads=${vault.reads.length} builds=${seen.builds.length} agentMarks=${vault.marks} backlinks=${vault.backlinkCalls} settle=${wait}ms`);
    expect(seen.builds.at(-1)).toBe("Text 9");
    expect(wait).toBeLessThan(150);
    const numbers = shownNumbers();
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
  }, 20_000);

  it("opens every page when each is looked at for a moment", async () => {
    const view = await openFirst();
    await clickThrough(view, PATHS.slice(1, 5), 400);
    await act(() => sleep(300));
    console.info(`[open-fast] 4 clicks 400 ms apart: reads=${vault.reads.length} builds=${seen.builds.length}`);
    expect(seen.builds).toEqual(["Text 1", "Text 2", "Text 3", "Text 4"]);
  }, 20_000);

  it("opens a page at once when it is clicked after a pause", async () => {
    const view = await openFirst();
    await act(() => sleep(900));
    const wait = await clickThrough(view, [PATHS[1]!], 0);
    console.info(`[open-fast] one click after a pause: settle=${wait}ms`);
    expect(wait).toBeLessThan(150);
  });

  it("writes what was typed in the page that is left, byte for byte, however fast the next clicks come", async () => {
    const view = await openFirst();
    await act(async () => seen.onChange!("Typed in the first page\n"));
    await clickThrough(view, PATHS.slice(1), 20);
    // The vault stamps `updated` on a write; the rest of the header and the body are as they were typed.
    await waitFor(async () => expect((await vault.read(PATHS[0]!)).text).toMatch(/^---\nid: 01K5Y2WE1C0MEPAGE000000000\ntitle: Page 0\nupdated: [^\n]+\n---\nTyped in the first page\n$/), { timeout: 3000 });
    // The page opened last was not touched by the first page's writing.
    expect((await vault.read(PATHS[9]!)).text).toBe(SEED[PATHS[9]!]);
  }, 20_000);
});
