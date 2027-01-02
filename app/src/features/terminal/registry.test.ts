// Terminals through the life of their tabs, with a stand-in for the emulator
// and for the app.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mayLeave, somethingWorks, useCloseQuestion } from "../workspace/before-close";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { currentTab, initialLayout } from "../workspace/tabs";
import { setTerminalBackend, type Heard, type TerminalBackend } from "./backend";
import { besidePage, canGoBeside, showTerminal } from "./actions";
import { attach, dispose, endRun, start, termOf } from "./registry";
import { newPlace, idIn, placeFor, TERMINAL_VIEW, terminalState, useTerminals } from "./store";

const made = vi.hoisted(() => [] as { written: string; gone: boolean; options: Record<string, unknown>; type(data: string): void; name(title: string): void }[]);
vi.mock("./emulator", () => ({
  FitAddon: class {
    fit() {}
  },
  Terminal: class {
    written = "";
    gone = false;
    modes = { bracketedPasteMode: true };
    constructor(public options: Record<string, unknown>) {
      made.push(this);
    }
    write(data: Uint8Array | string, done?: () => void) {
      this.written += typeof data === "string" ? data : new TextDecoder().decode(data);
      done?.();
    }
    dispose() {
      this.gone = true;
    }
    loadAddon() {}
    open() {}
    type: (data: string) => void = () => {};
    onData(heard: (data: string) => void) {
      this.type = heard;
    }
    name: (title: string) => void = () => {};
    onTitleChange(heard: (title: string) => void) {
      this.name = heard;
    }
    onResize() {}
    registerLinkProvider() {}
    attachCustomKeyEventHandler() {}
    reset() {}
    focus() {}
  },
}));

let heard: Map<string, Heard>;
let closed: string[];
let busy: boolean;
const shown = { find() {}, askPaste() {}, menu() {} };
const ws = () => useWorkspace.getState();
const settle = () => new Promise((done) => setTimeout(done, 5));

/** A tab with a terminal in which `kind` runs; its id and its tab's. */
async function running(kind: "claude-code" | "shell" = "claude-code") {
  const place = newPlace(kind);
  const id = idIn(place)!;
  ws().openTab(place);
  const tab = currentTab(ws().layout).id;
  await start(id, kind);
  return { id, tab };
}
const close = (tab: string) => ws().closeTab(ws().layout.panes.find((p) => p.tabs.some((t) => t.id === tab))!.id, tab);
const print = (id: string, text: string) => heard.get(terminalState(id)!.backend!)!.output(new TextEncoder().encode(text));

beforeEach(() => {
  made.length = 0;
  heard = new Map();
  closed = [];
  busy = true;
  useWorkspace.setState({ client: new MemoryVault({}), layout: initialLayout(), toasts: [] });
  setTerminalBackend({
    open: async (_request: unknown, listener: Heard) => {
      const id = `b${heard.size}`;
      heard.set(id, listener);
      return { id, session: "s" };
    },
    write: async () => {},
    resize: async () => {},
    ack: async () => {},
    busy: async () => busy,
    close: async (id: string) => void closed.push(id),
  } as unknown as TerminalBackend);
});
afterEach(() => {
  useCloseQuestion.getState().asked?.answer(false);
  for (const id of Object.keys(useTerminals.getState().of)) dispose(id);
  setTerminalBackend(null);
});

describe("a terminal", () => {
  it("goes on while nothing shows it, and is the same when it is shown again", async () => {
    const { id } = await running();
    const box = document.createElement("div");
    document.body.append(box);
    const off = attach(id, box, shown);
    const host = box.firstElementChild;
    expect(host).toBeTruthy();
    const term = termOf(id);
    off();
    expect(box.childElementCount).toBe(0);
    print(id, "while hidden");
    attach(id, box, shown);
    expect(box.firstElementChild).toBe(host);
    expect(termOf(id)).toBe(term);
    expect(made[0]!.written).toContain("while hidden");
    expect(closed).toEqual([]);
    box.remove();
  });

  it("stays through a move to another pane and another page in its tab", async () => {
    const { id, tab } = await running();
    ws().openTab({ view: "home" });
    ws().openRight({ view: "journal" });
    const pane = ws().layout.panes.find((p) => p.tabs.some((t) => t.id === tab))!;
    ws().selectTab(pane.id, tab);
    ws().go({ view: "journal" });
    await settle();
    expect(terminalState(id)?.phase).toBe("running");
    expect(made[0]!.gone).toBe(false);
  });

  it("ends with its tab once it is over", async () => {
    const { id, tab } = await running();
    heard.get("b0")!.exit(0);
    expect(terminalState(id)?.phase).toBe("ended");
    close(tab);
    await settle();
    expect(useCloseQuestion.getState().asked).toBeNull();
    expect(terminalState(id)).toBeUndefined();
    expect(made[0]!.gone).toBe(true);
  });

  it("starts again in the same place, and no longer hears the one before", async () => {
    const { id } = await running();
    const first = heard.get("b0")!;
    first.exit(1);
    await start(id, "claude-code");
    first.output(new TextEncoder().encode("late"));
    first.exit(1);
    expect(terminalState(id)).toMatchObject({ phase: "running", backend: "b1" });
    expect(made).toHaveLength(1);
    expect(made[0]!.written).not.toContain("late");
  });

  it("says why it could not start", async () => {
    setTerminalBackend({ open: async () => Promise.reject("Not here") } as unknown as TerminalBackend);
    const place = newPlace();
    ws().openTab(place);
    expect(await start(idIn(place)!, "shell")).toBe(false);
    expect(terminalState(idIn(place)!)).toMatchObject({ phase: "failed", problem: "Not here" });
  });
});

/** What each pane shows, left to right. */
const inFront = () => ws().layout.panes.map((pane) => pane.tabs.find((t) => t.id === pane.active)!.place.view);
const notice = () => ws().toasts.at(-1);

describe("a terminal whose tab closes", () => {
  it("goes on, and says where it is found again and how to end it", async () => {
    const { id, tab } = await running();
    close(tab);
    await settle();
    expect(useCloseQuestion.getState().asked).toBeNull();
    expect(ws().layout.panes.some((p) => p.tabs.some((t) => t.id === tab))).toBe(false);
    expect(terminalState(id)?.phase).toBe("running");
    expect(closed).toEqual([]);
    expect(notice()?.text).toBe("Claude Code keeps running. Open it again under Terminal.");
    notice()!.action!.run();
    expect(terminalState(id)).toBeUndefined();
    expect(closed).toEqual(["b0"]);
  });

  it("is opened again from the main page", async () => {
    const { id, tab } = await running();
    close(tab);
    await settle();
    ws().openTab(newPlace());
    const main = currentTab(ws().layout).id;
    showTerminal(id, main);
    expect(currentTab(ws().layout)).toMatchObject({ id: main, place: placeFor(id, "claude-code") });
    expect(terminalState(id)?.phase).toBe("running");
  });

  it("is told of once when several close in one go", async () => {
    const one = await running();
    const two = await running();
    close(one.tab);
    close(two.tab);
    await settle();
    expect(ws().toasts).toHaveLength(1);
    expect(notice()?.text).toBe("2 terminals keep running. Open them again under Terminal.");
    notice()!.action!.run();
    expect(closed.toSorted()).toEqual(["b0", "b1"]);
  });

  it("goes with its tab when it is a shell nobody used, and stays once a line was entered", async () => {
    const first = await running("shell");
    close(first.tab);
    await settle();
    expect(terminalState(first.id)).toBeUndefined();
    expect(ws().toasts).toEqual([]);
    const second = await running("shell");
    made.at(-1)!.type("npm test\r");
    close(second.tab);
    await settle();
    expect(terminalState(second.id)?.phase).toBe("running");
    expect(notice()?.text).toBe("The shell keeps running. Open it again under Terminal.");
  });

  it("says nothing where it was only among the steps of a tab", async () => {
    const { id, tab } = await running();
    ws().go({ view: "journal" });
    close(tab);
    await settle();
    expect(terminalState(id)?.phase).toBe("running");
    expect(ws().toasts).toEqual([]);
  });

  it("is no longer listed once it ends", async () => {
    const { id, tab } = await running();
    close(tab);
    heard.get("b0")!.exit(0);
    await settle();
    expect(terminalState(id)).toBeUndefined();
  });

  it("closes with its pane at once", async () => {
    const { id } = await running();
    ws().openRight({ view: "journal" });
    ws().closePane(ws().layout.panes[0]!.id);
    await settle();
    expect(ws().layout.panes).toHaveLength(1);
    expect(terminalState(id)?.phase).toBe("running");
  });
});

describe("ending a terminal", () => {
  it("leaves what it printed in its tab", async () => {
    const { id } = await running();
    print(id, "the last words");
    endRun(id);
    expect(closed).toEqual(["b0"]);
    heard.get("b0")!.exit(null);
    expect(terminalState(id)?.phase).toBe("ended");
    expect(made[0]!.gone).toBe(false);
  });

  it("takes one without a tab away", async () => {
    const { id, tab } = await running();
    close(tab);
    await settle();
    endRun(id);
    expect(closed).toEqual(["b0"]);
    expect(terminalState(id)).toBeUndefined();
  });
});

describe("before the app goes", () => {
  it("asks only while something would be lost", async () => {
    expect(await somethingWorks()).toBe(false);
    expect(await mayLeave()).toBe(true);
    const shell = await running("shell");
    expect(await somethingWorks()).toBe(false);
    made.at(-1)!.type("npm test\r");
    expect(await somethingWorks()).toBe(true);
    busy = false;
    expect(await somethingWorks()).toBe(false);
    busy = true;
    dispose(shell.id);
    const { id, tab } = await running();
    close(tab);
    const leaving = mayLeave();
    await settle();
    expect(useCloseQuestion.getState().asked?.title).toBe("Claude Code is still running. Close KastenFlow?");
    useCloseQuestion.getState().asked!.answer(false);
    expect(await leaving).toBe(false);
    expect(terminalState(id)?.phase).toBe("running");
  });
});

describe("what a program says it is at", () => {
  it("is kept without its spinner, and changes nothing while only that turns", async () => {
    const { id } = await running();
    made[0]!.name("⠂ Tidy the notes");
    const state = terminalState(id);
    expect(state?.title).toBe("Tidy the notes");
    made[0]!.name("⠐ Tidy the notes");
    expect(terminalState(id)).toBe(state);
  });
});

describe("terminals side by side", () => {
  it("brings the last page back here as a terminal goes to the right", async () => {
    ws().go({ view: "journal" });
    ws().go({ view: TERMINAL_VIEW });
    const place = newPlace("claude-code");
    const id = idIn(place)!;
    ws().settlePlace(currentTab(ws().layout).id, place);
    await start(id, "claude-code");
    expect(canGoBeside(id)).toBe(true);
    besidePage(id);
    expect(inFront()).toEqual(["journal", TERMINAL_VIEW]);
    expect(terminalState(id)?.phase).toBe("running");
    expect(idIn(currentTab(ws().layout).place)).toBe(id);
  });

  it("opens one from the main page beside the page that was there before", async () => {
    const { id, tab } = await running();
    close(tab);
    await settle();
    ws().go({ view: "journal" });
    ws().go(newPlace());
    showTerminal(id, currentTab(ws().layout).id, "right");
    expect(inFront()).toEqual(["journal", TERMINAL_VIEW]);
    expect(idIn(currentTab(ws().layout).place)).toBe(id);
  });

  it("brings one that waits behind in another pane to this one, and the main page goes", async () => {
    const { id, tab } = await running();
    ws().openTab({ view: "home" });
    ws().openRight(newPlace());
    const main = currentTab(ws().layout).id;
    showTerminal(id, main);
    const [left, right] = ws().layout.panes;
    expect(right!.tabs.map((t) => t.id)).toEqual([tab]);
    expect(left!.tabs.some((t) => t.id === tab)).toBe(false);
  });

  it("goes to one that is in sight, and leaves both where they are", async () => {
    const { id } = await running();
    ws().openRight(newPlace());
    showTerminal(id, currentTab(ws().layout).id);
    expect(ws().layout.panes).toHaveLength(2);
    expect(ws().layout.focus).toBe(ws().layout.panes[0]!.id);
  });

  it("has nothing to bring back where the terminal is all there is", async () => {
    const place = newPlace("claude-code");
    useWorkspace.setState({ layout: initialLayout(place) });
    await start(idIn(place)!, "claude-code");
    expect(canGoBeside(idIn(place)!)).toBe(false);
  });
});
