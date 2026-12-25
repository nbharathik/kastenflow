// App-wide shortcuts. Keys
// come from the person's keymap (features/shortcuts); the editor sees keys
// first, and anything it handled arrives here prevented.

import { useEffect } from "react";

import { useShell } from "../../lib/store";
import { chatShortcut } from "../chat/focus";
import { startsGoing, waitForLetter } from "../shortcuts/go-to";
import { bindingOf, isMac } from "../shortcuts/keymap";
import { useKeys } from "../shortcuts/store";
import { usePlugins } from "../../plugins/registry";
import { toggleFoldOfOpenPage } from "./page/properties-fold";
import { goToLastTyped, hearTyping } from "./last-typed";
import { endStepping, isStepping, stepBack, stepForward, stepsBlocked } from "./step";
import { goToPart } from "../../shell/parts";
import { missing } from "./overlays/needs";
import { cycleTab } from "./overlays/window-actions";
import { usePrefs } from "./prefs";
import { useWorkspace } from "./store";
import { redoNewest, undoNewest } from "./undo";

function editable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el && (el.isContentEditable || el.tagName === "INPUT" || el.tagName === "TEXTAREA"));
}

/** What keys do that the palette's commands do not, or do differently. */
const KEY_ACTIONS: Record<string, () => void> = {
  palette: () => useShell.getState().setPalette(!useShell.getState().paletteOpen),
  shortcuts: () => useShell.getState().setShortcuts(!useShell.getState().shortcutsOpen),
  back: stepBack,
  forward: stepForward,
  "last-typed": goToLastTyped,
  "next-tab": () => cycleTab(1),
  "prev-tab": () => cycleTab(-1),
  "toggle-properties": toggleFoldOfOpenPage,
  undo: () => void undoNewest(),
  redo: () => void redoNewest(),
  "next-part": () => goToPart(1),
  "prev-part": () => goToPart(-1),
  // At once, before the commands are loaded: what is typed next belongs in the chat, not in the page.
  "chat-dock": chatShortcut,
};

/** Text being typed in. A checkbox or a slider is an input too, but holds none. */
const TEXT = 'textarea, select, input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="color"])';

/** Whether Ctrl+Z belongs to what is being edited: text, a whiteboard or a deck, which each keep an undo of their own. With
 * the focus on nothing, a board or a deck in front still has the key. */
function undoesItself(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (el && (el.isContentEditable || el.matches(TEXT) || el.closest(".ks-editor, .kasten-board"))) return true;
  const { place } = useWorkspace.getState();
  return (!el || el === document.body) && Boolean(place.path) && (place.view === "boards" || place.view === "slides");
}

// The palette's commands are many files of code the first window does not
// need to draw: they load in a quiet moment after it, or on the first key that
// needs them (which then runs as soon as they are there).
type Commands = typeof import("./overlays/commands");
let loaded: Commands | null = null;
let loading: Promise<Commands> | null = null;
let commands: Map<string, () => void> | null = null;
const waiting = new Map<string, () => void>();

/** Loads the palette's commands, once. */
export function loadCommands(): Promise<Commands> {
  return (loading ??= import("./overlays/commands").then((m) => {
    loaded = m;
    commands = null;
    return m;
  }));
}

// A plugin turned on or off adds or takes away its commands' keys.
usePlugins.subscribe((state, before) => {
  if (state.loaded !== before.loaded) commands = null;
});

/** What a command id runs. Before the commands are loaded, an id the keys know
 * gives an action that loads them and then runs it. */
export function runFor(id: string): (() => void) | null {
  const keyed = KEY_ACTIONS[id];
  if (keyed) return keyed;
  if (!loaded) {
    let wait = waiting.get(id);
    if (!wait) {
      const again = () => void loadCommands().then(() => runFor(id)?.());
      waiting.set(id, (wait = again));
    }
    return wait;
  }
  commands ??= new Map(
    loaded.allCommands().map((c) => [
      c.id,
      () => {
        const why = missing(c);
        if (why) useWorkspace.getState().toast(why);
        else c.run();
      },
    ]),
  );
  // Some commands come with what is in front (a table's groups), after the list was made.
  if (!commands.has(id) && loaded.allCommands().some((c) => c.id === id)) {
    commands = null;
    return runFor(id);
  }
  return commands.get(id) ?? GONE;
}

/** A key set for a command that is not there: its plugin is off, or what it works on is not open. */
const GONE = () => useWorkspace.getState().toast("The command of this key is not available here. Its plugin may be off");

const runCommand = (id: string) => runFor(id)?.();

/** G on its own waits for a letter (features/shortcuts/go-to.ts), but not over a board or a deck, whose letters are their own. */
function startsGo(event: KeyboardEvent): boolean {
  if (!usePrefs.getState().singleKeys || !startsGoing(event)) return false;
  const { place } = useWorkspace.getState();
  return !(place.path && (place.view === "boards" || place.view === "slides") && event.target === document.body);
}

const startGo = () => waitForLetter(runCommand);

/** The id of the command bound to a key. */
function idFor(binding: string | null): string | undefined {
  if (!binding) return undefined;
  const { lookup } = useKeys.getState();
  // On macOS Ctrl works as Cmd too, unless a command has that Ctrl key.
  return lookup.get(binding) ?? (isMac() && binding.startsWith("Ctrl+") ? lookup.get(`Mod+${binding.slice(5)}`) : undefined);
}

const isStep = (id: string | undefined) => id === "back" || id === "forward";

/** "?" on its own, outside a text and a dialog, opens the list of all keys, as long as single letters may do things. */
function asksForKeys(event: KeyboardEvent): boolean {
  if (event.key !== "?" || event.ctrlKey || event.metaKey || event.altKey || !usePrefs.getState().singleKeys) return false;
  const el = event.target instanceof HTMLElement ? event.target : null;
  return !(el && (el.isContentEditable || el.matches(TEXT))) && !document.querySelector('[aria-modal="true"]');
}

/** The action for a key press, or null. Exported for tests. */
export function actionFor(event: KeyboardEvent): (() => void) | null {
  const shell = useShell.getState();
  if (event.key === "Escape" && shell.focusMode && !document.querySelector('[aria-modal="true"]')) return shell.toggleFocus;
  if (asksForKeys(event)) return KEY_ACTIONS.shortcuts!;
  if (startsGo(event)) return startGo;
  const mac = isMac();
  const binding = bindingOf(event, mac);
  const id = idFor(binding);
  if (!binding || !id) return null;
  // An open dialog keeps keys to itself; the key that opened the palette or
  // the shortcut sheet still closes it, and Back closes a center peek.
  if (isStep(id) ? stepsBlocked() : document.querySelector('[aria-modal="true"]') && !((id === "palette" && shell.paletteOpen) || (id === "shortcuts" && shell.shortcutsOpen))) return null;
  if ((id === "undo" || id === "redo") && undoesItself(event.target)) return null;
  // On macOS Option types characters and Option+arrow moves by word. A function key types nothing.
  if (mac && editable(event.target) && /^(?:Alt|Shift)/.test(binding) && !/F\d+$/.test(binding)) return null;
  return runFor(id);
}

/** After a step, the keys that step go on doing so until something else is pressed. The page come back to has its caret, or the
 * card that was chosen, focused again, and there the same keys may change it: Alt+← moves a board's card to another column. */
function stepAgain(event: KeyboardEvent): void {
  if (!isStepping() || event.isComposing || ["Alt", "Control", "Meta", "Shift"].includes(event.key)) return;
  const id = idFor(bindingOf(event, isMac()));
  if (!isStep(id) || stepsBlocked()) return endStepping();
  event.preventDefault();
  event.stopPropagation();
  if (!event.repeat) runFor(id!)?.();
}

export function useGlobalShortcuts(): void {
  useEffect(() => {
    // A key pressed while the vault is still opening (Ctrl+N the moment the
    // window appears) runs once it is open, rather than finding no vault.
    let held: (() => void) | null = null;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const action = actionFor(event);
      if (!action) return;
      event.preventDefault();
      // One press is one step, however long the key is held.
      if (event.repeat && (action === stepBack || action === stepForward)) return;
      if (useWorkspace.getState().ready) action();
      else held = action;
    };
    const stop = useWorkspace.subscribe((state) => {
      if (!state.ready || !held) return;
      const action = held;
      held = null;
      action();
    });
    window.addEventListener("keydown", stepAgain, true);
    window.addEventListener("pointerdown", endStepping, true);
    window.addEventListener("keydown", onKey);
    document.addEventListener("input", hearTyping, true);
    // The commands load once the window is quiet, so the first key finds them
    // (not in development or tests: Vite compiles each file as it is asked for, and a key loads them anyway).
    const early = !import.meta.env.DEV && import.meta.env.MODE !== "test";
    const idle = early && typeof requestIdleCallback === "function" ? requestIdleCallback(() => void loadCommands(), { timeout: 3000 }) : null;
    const timer = early && idle === null ? setTimeout(() => void loadCommands(), 1500) : null;
    return () => {
      window.removeEventListener("keydown", stepAgain, true);
      window.removeEventListener("pointerdown", endStepping, true);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("input", hearTyping, true);
      if (idle !== null) cancelIdleCallback(idle);
      if (timer !== null) clearTimeout(timer);
      stop();
    };
  }, []);
}
