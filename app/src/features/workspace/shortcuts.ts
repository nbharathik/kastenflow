// App-wide shortcuts. Keys
// come from the person's keymap (features/shortcuts); the editor sees keys
// first, and anything it handled arrives here prevented.

import { useEffect } from "react";

import { useShell } from "../../lib/store";
import { chatShortcut } from "../chat/focus";
import { bindingOf, isMac } from "../shortcuts/keymap";
import { useKeys } from "../shortcuts/store";
import { editing, modalOpen } from "../../lib/keys";
import { startGo } from "../key-hints/go";
import { toggleLetters } from "../letters/start";
import { keyUsed } from "../key-hints/mouse-count";
import { presenting } from "../key-hints/presenting";
import { usePlugins } from "../../plugins/registry";
import { toggleFoldOfOpenPage } from "./page/properties-fold";
import { hearTyping } from "./last-typed";
import { endStepping, isStepping, stepBack, stepForward, stepsBlocked } from "./step";
import { goToPart } from "../../shell/parts";
import { missing } from "./overlays/needs";
import { usePrefs } from "./prefs";
import { useWorkspace } from "./store";
import { focusedPane } from "./tabs";
import { redoNewest, stepOnPage, undoNewest } from "./undo";
import { openSettingsAt, useSettingsJump } from "./views/settings/jump";
import { leaveSettings } from "./views/settings/leaving";

function editable(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(el && (el.isContentEditable || el.tagName === "INPUT" || el.tagName === "TEXTAREA"));
}

/** The next tab or the one before; where there is no other, it says so. */
function turnTab(step: 1 | -1): void {
  const { layout, toast, cycleTab } = useWorkspace.getState();
  if (focusedPane(layout).tabs.length < 2) return toast(layout.panes.length > 1 ? "This pane has only one tab" : "This is the only tab");
  cycleTab(step);
}

/** What keys do that the palette's commands do not, or do differently. */
const KEY_ACTIONS: Record<string, () => void> = {
  palette: () => {
    const { paletteOpen, setPalette } = useShell.getState();
    // From Settings it takes the window's place; a half-filled form is asked about first.
    if (!paletteOpen && useSettingsJump.getState().open) leaveSettings(() => setPalette(true));
    else setPalette(!paletteOpen);
  },
  shortcuts: () => useShell.getState().setShortcuts(!useShell.getState().shortcutsOpen),
  back: stepBack,
  forward: stepForward,
  "next-tab": () => turnTab(1),
  "prev-tab": () => turnTab(-1),
  "toggle-properties": toggleFoldOfOpenPage,
  undo: () => void undoNewest(),
  redo: () => void redoNewest(),
  // Not from the palette's commands, which may not have loaded yet: the next letters are for its search.
  settings: () => openSettingsAt({ focusSearch: true }),
  "next-part": () => goToPart(1),
  "prev-part": () => goToPart(-1),
  // With no peek open there is no list to go along.
  "peek-next": () => void import("../peek/order").then((m) => m.peekStep(1)),
  "peek-prev": () => void import("../peek/order").then((m) => m.peekStep(-1)),
  // At once, before the commands are loaded: what is typed next belongs in the chat, not in the page.
  "chat-dock": chatShortcut,
  letters: toggleLetters,
};

/** Whether Ctrl+Z belongs to what is being edited: text, a whiteboard or a deck, which each keep an undo of their own. With
 * the focus on nothing, a board or a deck in front still has the key. */
function undoesItself(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (editing(el) || el?.closest(".ks-editor, .kasten-board")) return true;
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

/** The id of the command bound to a key. */
function idFor(binding: string | null): string | undefined {
  if (!binding) return undefined;
  const { lookup } = useKeys.getState();
  // On macOS Ctrl works as Cmd too, unless a command has that Ctrl key.
  return lookup.get(binding) ?? (isMac() && binding.startsWith("Ctrl+") ? lookup.get(`Mod+${binding.slice(5)}`) : undefined);
}

const isStep = (id: string | undefined) => id === "back" || id === "forward";

/** Whether a letter on its own is free for the app: not in a text or a dialog, and only while single letters may do things. */
const freeLetter = (event: KeyboardEvent): boolean =>
  !event.ctrlKey && !event.metaKey && !event.altKey && usePrefs.getState().singleKeys && !editing(event.target) && !modalOpen();

/** Goes on from G to the view of the next letter. */
const goOn = (): void =>
  startGo((id) => {
    keyUsed(id);
    runFor(id)?.();
  });

/** Whether Settings is the only dialog open. */
const onlySettings = (): boolean => useSettingsJump.getState().open && document.querySelectorAll('[aria-modal="true"]').length === 1;

/** The action for a key press, or null. Exported for tests. */
export function actionFor(event: KeyboardEvent): (() => void) | null {
  const shell = useShell.getState();
  if (event.key === "Escape" && shell.focusMode && !document.querySelector('[aria-modal="true"]')) return shell.toggleFocus;
  if (event.key === "?" && freeLetter(event)) return KEY_ACTIONS.shortcuts!;
  if (event.key.toLowerCase() === "g" && !event.shiftKey && freeLetter(event) && !presenting()) return goOn;
  const mac = isMac();
  const binding = bindingOf(event, mac);
  const id = idFor(binding);
  // A suggested change has its keys from the page that shows it (features/suggestions); elsewhere they do nothing.
  if (!binding || !id || id.startsWith("suggestion-")) return null;
  // An open dialog keeps keys to itself; the key that opened the palette or
  // the shortcut sheet still closes it, the palette opens from Settings, and Back closes a center peek.
  if (isStep(id) || id.startsWith("peek-") ? stepsBlocked() : document.querySelector('[aria-modal="true"]') && !((id === "palette" && (shell.paletteOpen || onlySettings())) || (id === "shortcuts" && shell.shortcutsOpen))) return null;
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

/** Ctrl+Z in a page's text after its title, a property or its picture was changed takes that back, unless the text was
 * changed since. The text has the key first, so this looks before it does. */
function undoBesideText(event: KeyboardEvent): void {
  if (event.isComposing || !(event.ctrlKey || event.metaKey) || !(event.target as Element | null)?.closest?.(".kasten-page .ProseMirror")) return;
  const id = idFor(bindingOf(event, isMac()));
  if ((id !== "undo" && id !== "redo") || !stepOnPage(id)) return;
  event.preventDefault();
  event.stopPropagation();
  runFor(id)?.();
}

/** The key for the letters is seen before anything else: they are for a dialog, an open menu and an editor as well. */
function lettersFirst(event: KeyboardEvent): void {
  if (event.isComposing || idFor(bindingOf(event, isMac())) !== "letters") return;
  // A key being chosen in Settings, and a show, keep it.
  if (document.querySelector("[data-takes-keys]") || presenting()) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (event.repeat) return;
  keyUsed("letters");
  toggleLetters();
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
      if (event.repeat && (action === stepBack || action === stepForward || action === goOn)) return;
      const id = idFor(bindingOf(event, isMac()));
      if (id) keyUsed(id);
      // The box of Ctrl+K takes what is typed while the vault opens, and looks once it is open.
      if (useWorkspace.getState().ready || action === KEY_ACTIONS.palette) action();
      else held = action;
    };
    const stop = useWorkspace.subscribe((state) => {
      if (!state.ready || !held) return;
      const action = held;
      held = null;
      action();
    });
    window.addEventListener("keydown", lettersFirst, true);
    window.addEventListener("keydown", stepAgain, true);
    window.addEventListener("keydown", undoBesideText, true);
    window.addEventListener("pointerdown", endStepping, true);
    window.addEventListener("keydown", onKey);
    document.addEventListener("input", hearTyping, true);
    // The commands load once the window is quiet, so the first key finds them
    // (not in development or tests: Vite compiles each file as it is asked for, and a key loads them anyway).
    const early = !import.meta.env.DEV && import.meta.env.MODE !== "test";
    const idle = early && typeof requestIdleCallback === "function" ? requestIdleCallback(() => void loadCommands(), { timeout: 3000 }) : null;
    const timer = early && idle === null ? setTimeout(() => void loadCommands(), 1500) : null;
    return () => {
      window.removeEventListener("keydown", lettersFirst, true);
      window.removeEventListener("keydown", stepAgain, true);
      window.removeEventListener("keydown", undoBesideText, true);
      window.removeEventListener("pointerdown", endStepping, true);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("input", hearTyping, true);
      if (idle !== null) cancelIdleCallback(idle);
      if (timer !== null) clearTimeout(timer);
      stop();
    };
  }, []);
}
