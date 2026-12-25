// What the editor's chrome keeps besides the deck and the window state in `EditorUi`: how roomy the bars are, how wide the side panel
// is, which sections of the format options the person folded, and which part of the command palette is asked for. The choices that are about taste
// are kept in this browser (see storage.ts); each editor has one `Chrome`, found with `chromeOf(ui)`.

import { useSyncExternalStore } from "react";

import type { EditorUi } from "../ui-state.ts";
import { isFlagMap, isNumber, readStored, writeStored } from "./storage.ts";

export type Density = "comfortable" | "compact";

/** The side panel's width: what it is at first, and the least and most it may be. */
export const PANEL_WIDTH = { start: 250, min: 240, max: 640 } as const;

/** The column in the panel's place (the assistant, the deck notes): wider, since it is read and written in. */
export const DOCK_WIDTH = { start: 400, min: 300, max: 960 } as const;

export interface ChromeState {
  readonly density: Density;
  /** With something picked, the row of tools holds its formatting instead of what can be added. Off unless the person turned it on. */
  readonly formatBar: boolean;
  readonly panelWidth: number;
  readonly dockWidth: number;
  /** Sections the person folded (true) or opened (false) against their default; a section not named is as it starts. */
  readonly folds: Readonly<Record<string, boolean>>;
}

/** Which part of the command palette it opens on: all of it, or only the commands, the things to insert, or the slides. */
export type PaletteMode = "all" | "commands" | "insert" | "slides";

export const clampPanelWidth = (width: number): number => Math.round(Math.min(Math.max(width, PANEL_WIDTH.min), PANEL_WIDTH.max));

export const clampDockWidth = (width: number): number => Math.round(Math.min(Math.max(width, DOCK_WIDTH.min), DOCK_WIDTH.max));

const isFlag = (value: unknown): value is boolean => typeof value === "boolean";

const isDensity = (value: unknown): value is Density => value === "comfortable" || value === "compact";

export class Chrome {
  private current: ChromeState = {
    density: readStored<Density>("density", "comfortable", isDensity),
    formatBar: readStored<boolean>("format-bar", false, isFlag),
    panelWidth: clampPanelWidth(readStored("panel-width", PANEL_WIDTH.start, isNumber)),
    dockWidth: clampDockWidth(readStored("dock-width", DOCK_WIDTH.start, isNumber)),
    folds: readStored<Record<string, boolean>>("folds", {}, isFlagMap),
  };
  private readonly listeners = new Set<() => void>();
  /** What the command that opens the palette asked it to start on; read once by the palette as it opens. */
  private paletteAsked: PaletteMode = "all";

  get state(): ChromeState {
    return this.current;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): ChromeState => this.current;

  private patch(changes: Partial<ChromeState>): void {
    this.current = { ...this.current, ...changes };
    for (const listener of [...this.listeners]) listener();
  }

  setDensity(density: Density): void {
    if (density === this.current.density) return;
    writeStored("density", density);
    this.patch({ density });
  }

  toggleDensity(): void {
    this.setDensity(this.current.density === "compact" ? "comfortable" : "compact");
  }

  setFormatBar(formatBar: boolean): void {
    if (formatBar === this.current.formatBar) return;
    writeStored("format-bar", formatBar);
    this.patch({ formatBar });
  }

  /** Sets the width of the side panel; `keep: false` is for the middle of a drag, which is not worth remembering until it ends. */
  setPanelWidth(width: number, keep = true): void {
    const next = clampPanelWidth(width);
    if (keep) writeStored("panel-width", next);
    if (next !== this.current.panelWidth) this.patch({ panelWidth: next });
  }

  /** Sets the width of the column at the right, the same way. */
  setDockWidth(width: number, keep = true): void {
    const next = clampDockWidth(width);
    if (keep) writeStored("dock-width", next);
    if (next !== this.current.dockWidth) this.patch({ dockWidth: next });
  }

  /** Whether a section is folded away: what the person chose, else how it starts. */
  isFolded(id: string, startFolded = false): boolean {
    return this.current.folds[id] ?? startFolded;
  }

  toggleFold(id: string, startFolded = false): void {
    const folded = !this.isFolded(id, startFolded);
    const folds = { ...this.current.folds, [id]: folded };
    writeStored("folds", folds);
    this.patch({ folds });
  }

  /** Says which part of the palette the next opening starts on. */
  askPalette(mode: PaletteMode): void {
    this.paletteAsked = mode;
  }

  /** The part the palette was asked to start on, and back to all of it for the next opening. */
  takePalette(): PaletteMode {
    const mode = this.paletteAsked;
    this.paletteAsked = "all";
    return mode;
  }
}

const chromes = new WeakMap<EditorUi, Chrome>();

/** The chrome of an editor: made the first time it is asked for. */
export function chromeOf(ui: EditorUi): Chrome {
  let chrome = chromes.get(ui);
  if (!chrome) chromes.set(ui, (chrome = new Chrome()));
  return chrome;
}

/** The chrome's state, and a re-render when it changes. */
export function useChrome(ui: EditorUi): ChromeState {
  const chrome = chromeOf(ui);
  return useSyncExternalStore(chrome.subscribe, chrome.getSnapshot, chrome.getSnapshot);
}

/** One part of the chrome's state; the view re-renders only when that part changes (the width of a panel being dragged is not the bar's concern). */
export function useChromeValue<T>(ui: EditorUi, select: (state: ChromeState) => T): T {
  const chrome = chromeOf(ui);
  return useSyncExternalStore(
    chrome.subscribe,
    () => select(chrome.getSnapshot()),
    () => select(chrome.getSnapshot()),
  );
}
