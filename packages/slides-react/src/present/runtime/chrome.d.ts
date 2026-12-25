import type { RevealApi } from "reveal.js";

import type { Figure, KeyAction, KeyRow } from "./keys.js";

export interface ChromeOptions {
  /** The column and row of a slide by its number, counted from 1; null when there is no such slide. */
  locate?: (number: number) => [number, number] | null;
  /** What Esc does when nothing else is open. */
  onExit?: () => void;
  /** What S does. */
  onPresenter?: () => void;
  /** What F does; the page's own full screen when left out. */
  fullscreen?: () => void;
  /** What the page's own full screen fills. */
  fullscreenTarget?: HTMLElement;
  /** The mouse toolbar at the bottom left, shown while the pointer moves. Off when left out (the exported page has none). */
  toolbar?: boolean;
  /** The displays the show may be on; with it the toolbar has a menu to swap or pick one. */
  screens?: ShowScreens;
  /** More keys and toolbar buttons (the app's pen and highlighter). With a pen, P is no longer "back a slide". */
  extras?: ChromeExtras;
  /** A click on a picture shows it large. On when left out. */
  zoomPictures?: boolean;
  /** Called when the white screen comes and when it goes. */
  onWhite?: (on: boolean) => void;
  /** Called when the talk is asked to go on past its last step (not in one that goes round). */
  onEnd?: () => void;
  /** Whether the toolbar comes with the pointer wherever it is; only near the bottom edge when left out. */
  toolbarAnywhere?: () => boolean;
  /** The drawing of a toolbar button, by its id; its sign when null or left out. */
  icon?: (id: string) => SVGElement | null;
}

/** A toolbar button: its id, glyph, label, the key it is listed with, and what it does. */
export type ChromeTool = readonly [id: string, glyph: string, label: string, key: string, run: () => void];

export interface ChromeExtras {
  /** What more keys do, by the action the table of keys gives them. */
  keys?: Partial<Record<KeyAction, () => void>>;
  /** The rows these keys have in the list of keys, besides the pen's own. */
  rows?: readonly KeyRow[];
  tools?: readonly ChromeTool[];
  /** Esc: returns true when it put something away (a pen that was up). */
  escape?: () => boolean;
  /** Asked before a key does what it does: true when it was only for something that lies over the show. */
  takes?: (action: KeyAction | Figure) => boolean;
}

/** One display, as the toolbar's menu lists it. */
export interface ShowScreen {
  label: string;
  primary?: boolean;
  /** The show is on it. */
  current?: boolean;
}

export interface ShowScreens {
  list(): Promise<ShowScreen[]>;
  /** The show goes to the other display. */
  swap(): void;
  /** The show goes to the display with this label. */
  moveTo(label: string): void;
  /** Flashes each display's number. */
  identify?(): void;
}

export interface Chrome {
  destroy(): void;
  laser(on?: boolean): boolean;
  /** The white screen, up or down (toggled when left out). */
  white(on?: boolean): boolean;
  /** Brings the slide back from under a black or a white screen; returns whether one was up. */
  uncover(): boolean;
  /** Shows a toolbar button as pressed or not. */
  setPressed(id: string, on: boolean): void;
  hints(on?: boolean): boolean;
  /** Full screen on or off, as the F key does it. */
  fullscreen(): void;
}

/** Gives a running reveal.js the presentation's keys and tools, in `host`, an empty element inside the deck's window. */
export function attachChrome(reveal: RevealApi, host: HTMLElement, options?: ChromeOptions): Chrome;
