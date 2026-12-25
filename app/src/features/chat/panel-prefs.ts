// What the person chose for the chat panel in Settings → AI → Chat panel:
// whether selected text is added by itself, what happens to the chat when
// they switch pages, and whether answers may hold live blocks. Kept in this browser like the panel's width; stored
// values are checked, since anything may be there. (How many chats the list
// keeps and how many work at once are the backend's: chat_limits.)

import { create } from "zustand";

const KEY = "kasten.chat.panel";

/** "auto": a selection of 3 or more characters becomes a chip by itself. "manual": only "Add to chat" adds one. "never": selections are never offered. */
export type SelectedText = "auto" | "manual" | "never";

/** "keep": one chat, following the page. "bound": each page has its own chat. "new": a fresh chat for each page opened. */
export type OnSwitch = "keep" | "bound" | "new";

/** Where a link in a deck's assistant opens: "beside" the deck (the pane to its right), in a "tab" of its own, or "here", in the deck's own tab. */
export type AssistantLinks = "beside" | "tab" | "here";

/** Whether an answer may hold a block drawn live: when it helps, only when asked for one, or never. */
export type LiveBlocks = "automatic" | "fewer" | "off";

export interface PanelPrefs {
  selectedText: SelectedText;
  onSwitch: OnSwitch;
  assistantLinks: AssistantLinks;
  liveBlocks: LiveBlocks;
}

export const PANEL_DEFAULTS: PanelPrefs = { selectedText: "auto", onSwitch: "keep", assistantLinks: "beside", liveBlocks: "automatic" };

const SELECTED: readonly SelectedText[] = ["auto", "manual", "never"];
const SWITCH: readonly OnSwitch[] = ["keep", "bound", "new"];
const LINKS: readonly AssistantLinks[] = ["beside", "tab", "here"];
const BLOCKS: readonly LiveBlocks[] = ["automatic", "fewer", "off"];

function read(): PanelPrefs {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    const { selectedText, onSwitch, assistantLinks, liveBlocks } = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
    return {
      selectedText: SELECTED.includes(selectedText as SelectedText) ? (selectedText as SelectedText) : PANEL_DEFAULTS.selectedText,
      onSwitch: SWITCH.includes(onSwitch as OnSwitch) ? (onSwitch as OnSwitch) : PANEL_DEFAULTS.onSwitch,
      assistantLinks: LINKS.includes(assistantLinks as AssistantLinks) ? (assistantLinks as AssistantLinks) : PANEL_DEFAULTS.assistantLinks,
      liveBlocks: BLOCKS.includes(liveBlocks as LiveBlocks) ? (liveBlocks as LiveBlocks) : PANEL_DEFAULTS.liveBlocks,
    };
  } catch {
    return { ...PANEL_DEFAULTS };
  }
}

interface PanelState extends PanelPrefs {
  set(patch: Partial<PanelPrefs>): void;
}

export const usePanelPrefs = create<PanelState>()((set, get) => ({
  ...read(),
  set(patch) {
    set(patch);
    const { selectedText, onSwitch, assistantLinks, liveBlocks } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ selectedText, onSwitch, assistantLinks, ...(liveBlocks === PANEL_DEFAULTS.liveBlocks ? {} : { liveBlocks }) }));
    } catch {
      // The choice then lasts until the window closes.
    }
  },
}));

/** Reads the stored choice again (a test, after the storage was changed). */
export function reloadPanelPrefs(): void {
  usePanelPrefs.setState(read());
}
