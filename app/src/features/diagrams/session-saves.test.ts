// What a diagram's session does when a save does not go well: a change is kept
// and tried again until it is written, on this computer too; a file that is
// gone or changed while it was open costs nothing that was drawn; an answer
// that comes late is never taken for another; an editor that says nothing is
// said to be silent.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { flushOpenPage } from "../workspace/page/open-page";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import type { EditorAction } from "./protocol";
import { DrawioSession, type EditorStatus } from "./session";

const withBox = (label: string) => `<mxfile host="embed"><diagram id="p1" name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="${label}" vertex="1" parent="1"/></root></mxGraphModel></diagram></mxfile>`;
const picture = (label: string) => `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="10px" height="10px"><text>${label}</text></svg>`)}`;

type Export = Extract<EditorAction, { action: "export" }>;

let vault: MemoryVault;
let path: string;
let posted: EditorAction[];
let statuses: EditorStatus[];
let moved: string[];
/** Answers an export at once; without it the test answers. */
let answers: boolean;

/** The export answered as the editor does: with the request it was asked with. */
const answer = (session: DrawioSession, asked: Export, label: string, xml: string | null = null) =>
  session.handle({ event: "export", format: asked.format, data: picture(label), xml, asked: asked.asked });

const exportsAsked = () => posted.filter((a): a is Export => a.action === "export");

async function open(at = path): Promise<DrawioSession> {
  const file = await vault.diagram(at);
  const session: DrawioSession = new DrawioSession({
    path: at,
    xml: file.xml,
    hash: file.hash,
    dark: false,
    client: vault,
    post: (action) => {
      posted.push(action);
      if (action.action === "export" && answers) queueMicrotask(() => answer(session, action, "drawn", session.latest));
    },
    onStatus: (status) => statuses.push(status),
    onMoved: (to) => moved.push(to),
  });
  return session;
}

const started = async (at = path) => {
  const session = await open(at);
  session.handle({ event: "init" });
  session.handle({ event: "load" });
  return session;
};

/** Closing the tab, as the frame does it. */
const close = async (session: DrawioSession) => {
  session.closing();
  await session.flush().finally(() => session.dispose());
};

/** Makes every save fail with `why`, until the answer is called. */
function broken(why = "The disk is full"): () => void {
  const real = vault.saveDiagram.bind(vault);
  vault.saveDiagram = async () => {
    throw new Error(why);
  };
  return () => {
    vault.saveDiagram = real;
  };
}

const text = async (at = path) => (await vault.diagram(at)).xml;

beforeEach(async () => {
  vi.useFakeTimers();
  localStorage.clear();
  vault = new MemoryVault({});
  path = await vault.createDiagram("Login flow", null);
  posted = [];
  statuses = [];
  moved = [];
  answers = true;
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
});
afterEach(() => vi.useRealTimers());

describe("a save that fails", () => {
  it("keeps the change when the picture's save fails after the source's did, and writes it when the diagram is closed", async () => {
    const session = await started();
    const mend = broken();
    session.handle({ event: "autosave", xml: withBox("a") });
    // The source's save fails after 0.8 s, and the one with the picture after 2 s.
    await vi.advanceTimersByTimeAsync(2100);
    expect(statuses.at(-1)).toEqual({ kind: "error", message: "The disk is full" });
    mend();
    await close(session);
    expect(await text()).toContain('value="a"');
  });

  it("is tried again by itself, each time a little later, until it is written", async () => {
    const session = await started();
    const mend = broken();
    session.handle({ event: "autosave", xml: withBox("a") });
    await vi.advanceTimersByTimeAsync(2100);
    let tries = 0;
    vault.saveDiagram = async () => {
      tries += 1;
      throw new Error("The disk is full");
    };
    await vi.advanceTimersByTimeAsync(60_000);
    expect(tries).toBeGreaterThan(2);
    expect(tries).toBeLessThan(10);
    mend();
    await vi.advanceTimersByTimeAsync(61_000);
    expect(await text()).toContain('value="a"');
    expect(statuses.at(-1)).toEqual({ kind: "saved" });
    expect((await vault.diagram(path)).preview).toBe("fresh");
    const saved = (await vault.diagram(path)).hash;
    await vi.advanceTimersByTimeAsync(120_000);
    expect((await vault.diagram(path)).hash).toBe(saved);
    session.dispose();
  });

  it("is said when the diagram is closed all the same, kept on this computer, and put back when it is opened again", async () => {
    const session = await started();
    const mend = broken();
    session.handle({ event: "autosave", xml: withBox("not written") });
    await vi.advanceTimersByTimeAsync(900);
    await close(session);
    const toast = useWorkspace.getState().toasts.at(-1)!;
    expect(toast.text).toContain("“Login flow” could not be saved: The disk is full");
    expect(toast.action?.label).toBe("Try again");
    // The app was closed and opened since: what was drawn is still there.
    mend();
    posted = [];
    const again = await open();
    again.handle({ event: "init" });
    expect(posted.at(-1)).toMatchObject({ action: "load", xml: withBox("not written") });
    again.handle({ event: "load" });
    await vi.advanceTimersByTimeAsync(3000);
    expect(await text()).toContain("not written");
    again.dispose();
    // Written, it is not put back a second time.
    posted = [];
    const third = await open();
    third.handle({ event: "init" });
    expect(posted.at(-1)).toMatchObject({ action: "load", xml: await text() });
    third.dispose();
  });

  it("is written by “Try again” without opening the diagram", async () => {
    const session = await started();
    const mend = broken();
    session.handle({ event: "autosave", xml: withBox("later") });
    await close(session);
    const toast = useWorkspace.getState().toasts.at(-1)!;
    mend();
    toast.action!.run();
    await vi.advanceTimersByTimeAsync(10);
    expect(await text()).toContain('value="later"');
    expect(useWorkspace.getState().toasts.at(-1)!.text).toBe("Saved “Login flow”");
  });

  it("still counts among what waits after the diagram was closed, and is written once by whatever saves that", async () => {
    const session = await started();
    const mend = broken();
    session.handle({ event: "autosave", xml: withBox("left") });
    await close(session);
    expect(session.unsaved).toBe(false);
    expect(await flushOpenPage()).toEqual([{ path, title: "Login flow" }]);
    mend();
    // Asked twice at once, as when the app is closing while “Try again” is pressed: a second try beside the first would make a copy.
    expect(await Promise.all([flushOpenPage(), flushOpenPage()])).toEqual([[], []]);
    expect(await text()).toContain('value="left"');
    expect(await vault.diagrams()).toHaveLength(1);
  });

  it("does not put a change back over a file that changed since: it goes to a copy", async () => {
    const session = await started();
    const mend = broken();
    session.handle({ event: "autosave", xml: withBox("mine") });
    await close(session);
    mend();
    await vault.saveDiagram(path, withBox("theirs"), null, (await vault.diagram(path)).hash);
    const again = await started();
    await vi.advanceTimersByTimeAsync(3000);
    expect(await text()).toContain("theirs");
    expect(moved).toHaveLength(1);
    expect(await text(moved[0])).toContain("mine");
    again.dispose();
  });
});

describe("a file that is not as it was read", () => {
  it("goes on in the one copy a conflict made, also when that copy could not be read at first", async () => {
    const session = await started();
    await vault.saveDiagram(path, withBox("theirs"), null, (await vault.diagram(path)).hash);
    const read = vault.diagram.bind(vault);
    vault.diagram = async () => {
      throw new Error("The folder cannot be read");
    };
    session.handle({ event: "autosave", xml: withBox("mine") });
    await vi.advanceTimersByTimeAsync(900);
    expect(statuses.at(-1)).toMatchObject({ kind: "copy" });
    expect(session.unsaved).toBe(false);
    session.handle({ event: "autosave", xml: withBox("mine again") });
    await vi.advanceTimersByTimeAsync(900);
    expect(statuses.at(-1)).toEqual({ kind: "error", message: "The folder cannot be read" });
    vault.diagram = read;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await vault.diagrams()).toHaveLength(2);
    expect(moved).toHaveLength(1);
    expect(await text(moved[0])).toContain("mine again");
    expect(session.unsaved).toBe(false);
    session.dispose();
  });

  it("goes on as a diagram of its own when the file was moved or put in the trash elsewhere", async () => {
    const session = await started();
    await vault.trash(path);
    session.handle({ event: "autosave", xml: withBox("still drawing") });
    await vi.advanceTimersByTimeAsync(900);
    expect(moved).toEqual(["library/Login-flow-recovered.drawio"]);
    expect(statuses.at(-1)).toEqual({ kind: "copy", path: moved[0] });
    expect(await text(moved[0])).toContain("still drawing");
    session.handle({ event: "autosave", xml: withBox("and on") });
    await vi.advanceTimersByTimeAsync(3000);
    expect(await text(moved[0])).toContain("and on");
    expect(await vault.diagrams()).toHaveLength(1);
    session.dispose();
  });

  it("says where the last change went when that is found out as the diagram is closed", async () => {
    const session = await started();
    await vault.saveDiagram(path, withBox("theirs"), null, (await vault.diagram(path)).hash);
    session.handle({ event: "autosave", xml: withBox("mine") });
    await close(session);
    const toast = useWorkspace.getState().toasts.at(-1)!;
    expect(toast.text).toBe("“Login flow” changed elsewhere, so your last change is in a copy");
    expect(toast.action?.label).toBe("Open the copy");
  });
});

describe("an export that is answered late", () => {
  it("is not taken for the next one, whose picture would be of what the diagram was", async () => {
    answers = false;
    const session = await started();
    session.handle({ event: "autosave", xml: withBox("one") });
    // The picture of "one" takes longer than is waited for.
    await vi.advanceTimersByTimeAsync(2100 + 10_100);
    session.handle({ event: "autosave", xml: withBox("two") });
    await vi.advanceTimersByTimeAsync(2100);
    const [first, second] = exportsAsked();
    answer(session, first!, "one");
    await vi.advanceTimersByTimeAsync(10);
    expect((await vault.diagram(path)).preview).not.toBe("fresh");
    answer(session, second!, "two");
    await vi.advanceTimersByTimeAsync(10);
    expect(await vault.diagramPreview(path)).toContain("two");
    session.dispose();
  });

  it("is heard from an editor that does not say which request it answers, when it is of the kind that was asked for", async () => {
    answers = false;
    const session = await started();
    const png = session.ask({ action: "export", format: "png" }, 1000);
    await vi.advanceTimersByTimeAsync(0);
    session.handle({ event: "export", format: "xmlsvg", data: picture("other"), xml: null });
    session.handle({ event: "export", format: "png", data: "data:image/png;base64,AAAA", xml: null });
    expect((await png)?.data).toBe("data:image/png;base64,AAAA");
    session.dispose();
  });
});

describe("an editor that never answers", () => {
  it("is said to be silent, until it answers after all", async () => {
    const session = await open();
    await vi.advanceTimersByTimeAsync(19_000);
    expect(statuses).toEqual([]);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(statuses.at(-1)).toEqual({ kind: "silent", started: false });
    session.handle({ event: "init" });
    expect(statuses.at(-1)).toEqual({ kind: "loading" });
    // It has begun, and gets as long again to show the diagram.
    await vi.advanceTimersByTimeAsync(19_000);
    expect(statuses.at(-1)).toEqual({ kind: "loading" });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(statuses.at(-1)).toEqual({ kind: "silent", started: true });
    session.handle({ event: "load" });
    expect(statuses.at(-1)).toEqual({ kind: "ready" });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(statuses.at(-1)).toEqual({ kind: "ready" });
    session.dispose();
  });
});
