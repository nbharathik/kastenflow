// The terminals themselves: the emulator, its element and the program behind
// it, one for each id. They live here and not in React: a hidden tab, a tab
// moved to another pane, one that is no longer kept ready or one that closed
// only takes the element out of the page, and output goes on being written
// into it. What becomes of a terminal without a tab is in watch.ts.

import type { FitAddon } from "@xterm/addon-fit";
import type { Terminal } from "@xterm/xterm";

import { focusIsFree } from "../../lib/focus";
import { copyOrSay, said } from "../../lib/said";
import { say } from "../../lib/say";
import { useShell } from "../../lib/store";
import { isMac } from "../shortcuts/keymap";
import { terminalBackend } from "./backend";
import { wholeText } from "./find";
import { Acks, Typed } from "./flow";
import { keyFor, pasteable, pasteAsks, type KeyAct } from "./keys";
import { markedLinks, writtenLinks } from "./links";
import { stepFont, useTerminalPrefs } from "./prefs";
import { isLive, kindName, terminalState, useTerminals } from "./store";
import { onThemeChange, terminalFont, terminalTheme } from "./theme";
import { atPrompt, saidTitle } from "./title";
import type { TerminalKind } from "./types";
import { hasTab, watchLayout } from "./watch";
import { onWindows, windowsPty } from "./windows";

/** Lines kept above the screen. */
const SCROLLBACK = 10_000;
/** The program hears of a new size once it has settled. */
const RESIZE_MS = 60;
/** A paste key whose paste has not come by then (some web views send none) reads the clipboard itself. */
const PASTE_MS = 150;

/** What the view that shows a terminal does for it. */
export interface Shown {
  find(): void;
  /** Several lines for a shell that would run each: asks first. */
  askPaste(text: string): void;
  menu(at: { x: number; y: number }): void;
}

interface Live {
  id: string;
  host: HTMLDivElement;
  term: Terminal | null;
  fit: FitAddon | null;
  shown: Shown | null;
  /** It was asked to take the keyboard before it could. */
  wanted: boolean;
  acks: Acks;
  typed: Typed;
  /** Which start this is: what an earlier one still says is not heard. */
  run: number;
  size: { cols: number; rows: number };
  resizing: ReturnType<typeof setTimeout> | null;
  pasting: ReturnType<typeof setTimeout> | null;
}

const lives = new Map<string, Live>();
const { patch, set, forget } = useTerminals.getState();
const backendId = (id: string) => terminalState(id)?.backend ?? null;
// It ended, or the app is going: there is nobody to tell.
const quietly = (sent: Promise<unknown>) => void sent.catch(() => {});

function makeLive(id: string): Live {
  const host = document.createElement("div");
  host.className = "kasten-term-host";
  const live: Live = {
    id,
    host,
    term: null,
    fit: null,
    shown: null,
    wanted: false,
    acks: new Acks((bytes) => {
      const backend = backendId(id);
      if (backend) quietly(terminalBackend().ack(backend, bytes));
      return backend !== null;
    }),
    typed: new Typed((data) => {
      const backend = backendId(id);
      return backend ? terminalBackend().write(backend, data) : null;
    }),
    run: 0,
    size: { cols: 80, rows: 24 },
    resizing: null,
    pasting: null,
  };
  lives.set(id, live);
  return live;
}

/** The emulator for `live`, made as its first program starts. */
async function emulatorFor(live: Live): Promise<Terminal> {
  if (live.term) return live.term;
  const [{ Terminal, FitAddon }, pty] = await Promise.all([import("./emulator"), windowsPty()]);
  const { fontSize, screenReader } = useTerminalPrefs.getState();
  const term = new Terminal({
    ...live.size,
    allowProposedApi: false,
    cursorBlink: false,
    cursorInactiveStyle: "outline",
    fontFamily: terminalFont(),
    fontSize,
    lineHeight: 1.2,
    linkHandler: markedLinks(live.host),
    minimumContrastRatio: 4.5,
    screenReaderMode: screenReader,
    scrollback: SCROLLBACK,
    theme: terminalTheme(),
    ...(pty ? { windowsPty: pty } : {}),
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  // Closed while it loaded.
  if (!lives.has(live.id)) throw new Error("Closed");
  term.open(live.host);
  live.term = term;
  live.fit = fit;
  wire(live, term);
  if (term.textarea) term.textarea.setAttribute("aria-label", labelOf(live.id));
  fitNow(live.id);
  settleFocus(live);
  return term;
}

const labelOf = (id: string): string => `${kindName(terminalState(id)?.kind ?? null)} terminal. Press F6 to leave it`;

function wire(live: Live, term: Terminal): void {
  // What is typed, and the emulator's own answers to a program's questions.
  term.onData((data) => {
    live.typed.add(data);
    if (/[\r\n]/.test(data) && !terminalState(live.id)?.used) patch(live.id, { used: true });
  });
  term.onTitleChange((raw) => {
    const state = terminalState(live.id);
    const title = state ? saidTitle(raw, kindName(state.kind)) : null;
    // A spinner changes the title many times a second, and what it says stays.
    if (state && state.title !== title) patch(live.id, { title });
  });
  term.onResize(({ cols, rows }) => {
    live.size = { cols, rows };
    if (live.resizing) clearTimeout(live.resizing);
    live.resizing = setTimeout(() => {
      const backend = backendId(live.id);
      if (backend && isLive(terminalState(live.id))) quietly(terminalBackend().resize(backend, live.size.cols, live.size.rows));
    }, RESIZE_MS);
  });
  term.registerLinkProvider(writtenLinks(term, live.host));
  term.attachCustomKeyEventHandler((event) => onKey(live, term, event));
  // Before the emulator's own: a paste may need a question.
  live.host.addEventListener(
    "paste",
    (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (live.pasting) clearTimeout(live.pasting);
      live.pasting = null;
      const text = event.clipboardData?.getData("text/plain");
      if (text) paste(live.id, text);
    },
    true,
  );
  live.host.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    live.shown?.menu({ x: event.clientX, y: event.clientY });
  });
}

/** Whether the emulator goes on with a key. */
function onKey(live: Live, term: Terminal, event: KeyboardEvent): boolean {
  if (event.isComposing) return true;
  const state = terminalState(live.id);
  const act = keyFor(event, { mac: isMac(), picked: term.hasSelection(), agent: state !== undefined && state.kind !== "shell", ended: state !== undefined && !isLive(state) });
  if (act === "program") {
    // Nothing runs any more: Enter starts it again.
    if (event.type === "keydown" && event.key === "Enter" && !event.repeat && state && !isLive(state)) {
      event.preventDefault();
      event.stopPropagation();
      void start(live.id, state.kind, state.safe);
      return false;
    }
    return true;
  }
  if (event.type !== "keydown" || act === "window") return false;
  if (act === "paste") {
    // The web view pastes by itself, which needs no leave to read the clipboard.
    live.pasting ??= setTimeout(() => {
      live.pasting = null;
      void pasteClipboard(live.id);
    }, PASTE_MS);
    return false;
  }
  event.preventDefault();
  event.stopPropagation();
  doKey(live.id, act);
  return false;
}

function doKey(id: string, act: KeyAct): void {
  const live = lives.get(id);
  if (act === "copy") void copyPicked(id);
  else if (act === "find") live?.shown?.find();
  else if (act === "larger") stepFont(1);
  else if (act === "smaller") stepFont(-1);
  else if (act === "usual") stepFont(0);
  else if (act === "clear") clear(id);
  else if (act === "all") live?.term?.selectAll();
  else if (act === "palette") useShell.getState().setPalette(true);
  // What agents take for a new line in what is being written.
  else if (act === "newline") live?.typed.add("\u001b\r");
}

/** Starts `kind` in the terminal `id`, or starts it again there. Resolves once it runs or could not. */
export async function start(id: string, kind: TerminalKind, safe = false): Promise<boolean> {
  if (isLive(terminalState(id))) return true;
  watchLayout({ end: dispose, waits: waitsForLine });
  watchLook();
  const live = lives.get(id) ?? makeLive(id);
  const run = ++live.run;
  const mine = () => lives.get(id) === live && live.run === run;
  set({ id, kind, safe: safe && kind !== "shell", phase: "starting", backend: null, session: null, code: null, problem: null, since: Date.now(), title: null, used: false });
  try {
    const term = await emulatorFor(live);
    if (!mine()) return false;
    live.acks.stop();
    term.reset();
    term.options.disableStdin = false;
    let ended: { code: number | null } | null = null;
    const over = (code: number | null) =>
      // After the last of what it printed.
      term.write("", () => {
        if (!mine()) return;
        term.options.disableStdin = true;
        patch(id, { phase: "ended", code });
        say(`${kindName(kind)} ended`);
      });
    const opened = await terminalBackend().open(
      { kind, safe: safe && kind !== "shell", ...live.size },
      {
        output: (bytes) => {
          if (mine()) term.write(bytes, () => mine() && live.acks.add(bytes.length));
        },
        exit: (code) => {
          if (!mine()) return;
          ended = { code };
          if (backendId(id)) over(code);
        },
      },
    );
    if (!mine()) {
      // Closed while it started.
      quietly(terminalBackend().close(opened.id));
      return false;
    }
    patch(id, { phase: "running", backend: opened.id, session: opened.session });
    live.acks.flush();
    void live.typed.next();
    quietly(terminalBackend().resize(opened.id, live.size.cols, live.size.rows));
    // It was over before it was said to run.
    if (ended) over((ended as { code: number | null }).code);
    return true;
  } catch (err) {
    if (mine()) patch(id, { phase: "failed", problem: err instanceof Error ? err.message : String(err) });
    return false;
  }
}

/** A shell on Windows that waits for the next line: that system does not say what runs in one, and the line the cursor is on does. */
function waitsForLine(id: string): boolean {
  const buffer = onWindows() ? termOf(id)?.buffer.active : undefined;
  return buffer?.type === "normal" && atPrompt(buffer.getLine(buffer.baseY + buffer.cursorY)?.translateToString(true) ?? "");
}

/** Ends what runs in a terminal. One with a tab stays there to be read, or started again; one without goes. */
export function endRun(id: string): void {
  const backend = backendId(id);
  if (!backend || !hasTab(id)) return dispose(id);
  quietly(terminalBackend().close(backend));
}

/** Ends a terminal for good, with what it printed. */
export function dispose(id: string): void {
  const live = lives.get(id);
  const backend = backendId(id);
  const phase = terminalState(id)?.phase;
  lives.delete(id);
  forget(id);
  if (!live) return;
  live.acks.stop();
  if (live.resizing) clearTimeout(live.resizing);
  if (live.pasting) clearTimeout(live.pasting);
  if (backend && phase !== "ended") quietly(terminalBackend().close(backend));
  live.host.remove();
  live.term?.dispose();
}

/** Puts a terminal's element into `box`. Returns how to take it out again; one that was shown elsewhere since stays there. */
export function attach(id: string, box: HTMLElement, shown: Shown): () => void {
  const live = lives.get(id);
  if (!live) return () => {};
  live.shown = shown;
  box.append(live.host);
  fitNow(id);
  settleFocus(live);
  return () => {
    if (live.shown === shown) live.shown = null;
    if (live.host.parentElement === box) live.host.remove();
  };
}

/** Whether a terminal is on show in another place than `box`. */
export const shownElsewhere = (id: string, box: HTMLElement | null): boolean => {
  const host = lives.get(id)?.host;
  return host !== undefined && host.isConnected && host.parentElement !== box;
};

/** Takes the size of the box it stands in; hidden or not yet laid out, it keeps the one it has. */
export function fitNow(id: string): void {
  const live = lives.get(id);
  if (!live?.fit || !live.host.isConnected || live.host.clientWidth === 0 || live.host.clientHeight === 0) return;
  live.fit.fit();
}

export const termOf = (id: string): Terminal | null => lives.get(id)?.term ?? null;

/** Gives a terminal the keyboard, as soon as it is on show. */
export function focusTerminal(id: string): void {
  const live = lives.get(id);
  if (!live) return;
  live.wanted = true;
  settleFocus(live);
}

function settleFocus(live: Live): void {
  if (!live.term || !live.host.isConnected || (!live.wanted && !focusIsFree())) return;
  live.wanted = false;
  live.term.focus();
}

export const findIn = (id: string): void => lives.get(id)?.shown?.find();

/** Copies what is picked and lets go of it; Ctrl+C stops the program again after that. */
export async function copyPicked(id: string): Promise<void> {
  const term = termOf(id);
  const text = term?.getSelection();
  if (!term || !text) return;
  if (await copyOrSay(text)) {
    term.clearSelection();
    say("Copied");
  }
}

export async function copyOutput(id: string): Promise<boolean> {
  const term = termOf(id);
  return term !== null && copyOrSay(wholeText(term.buffer.active), "the output");
}

/** Pastes `text`, after a question where each line would run as it comes. `sure`: the person said yes. */
export function paste(id: string, copied: string, sure = false): void {
  const live = lives.get(id);
  const text = pasteable(copied);
  if (!text || !live?.term || !isLive(terminalState(id))) return;
  if (!sure && live.shown && pasteAsks(text, live.term.modes.bracketedPasteMode)) live.shown.askPaste(text);
  else live.term.paste(text);
}

export async function pasteClipboard(id: string): Promise<void> {
  try {
    const text = await navigator.clipboard.readText();
    if (text) paste(id, text);
  } catch (err) {
    said("Could not paste")(err);
  }
}

/** Types into a terminal as the person would, without Enter. */
export const typeInto = (id: string, text: string): void => lives.get(id)?.term?.paste(pasteable(text));

export function clear(id: string): void {
  termOf(id)?.clear();
  say("Cleared", { about: "terminal" });
}

let looking = false;

/** Follows the window's colours and the settings, once the first terminal is there. */
function watchLook(): void {
  if (looking) return;
  looking = true;
  onThemeChange(() => {
    const theme = terminalTheme();
    for (const { term } of lives.values()) if (term) term.options.theme = theme;
  });
  useTerminalPrefs.subscribe(({ fontSize, screenReader }) => {
    for (const { id, term } of lives.values()) {
      if (!term) continue;
      if (term.options.screenReaderMode !== screenReader) term.options.screenReaderMode = screenReader;
      if (term.options.fontSize === fontSize) continue;
      term.options.fontSize = fontSize;
      fitNow(id);
    }
  });
}
