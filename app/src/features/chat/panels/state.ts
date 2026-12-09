// Which AI panels are open beside the pages. Kept apart from the panels' code
// on purpose: the page's button, the palette and the block menu name it, so it
// holds no chat store and no view, and the panels (AiPanels.tsx) load only when
// the first one is opened.

import { create } from "zustand";

import { useWorkspace } from "../../workspace/store";

export const DEFAULT_PANELS = 3;
const MOST_PANELS = 6;
/** Where the person's own limit is kept (a convenience of this window, not a vault setting). */
export const LIMIT_KEY = "kasten.ai.panels.max";

/** A block of a page a panel was asked about: its words, and the heading it sits under. */
export interface AskedBlock {
  text: string;
  heading?: string;
}

export interface PanelEntry {
  /** The page's id, or its path when it has none: the page keeps its panel through a rename. */
  key: string;
  path: string;
  id?: string;
  /** The block the latest "Ask AI" was about; the panel adds it to its thread as context. */
  block?: AskedBlock;
  /** Counts the times the panel was asked about a block, so the same block asked twice is added twice. */
  ask: number;
  /** Counts the times an open panel was asked to show again: it takes the focus then. */
  again: number;
  collapsed: boolean;
}

/** A page as a note of the list names it (an id that is not made yet is null). */
export interface PageRef {
  path: string;
  id?: string | null;
}

interface PanelsState {
  list: PanelEntry[];
  /** Opens the page's panel, or shows the one it has. "full" at the limit (nothing opened). */
  open(note: PageRef, block?: AskedBlock): "opened" | "shown" | "full";
  close(key: string): void;
  /** Folds a panel to its header, or opens it again. */
  toggle(key: string): void;
  /** Closes every panel (the vault changed: a panel belongs to a page of the vault it was opened in). */
  clear(): void;
}

export const panelKey = (note: PageRef): string => note.id ?? note.path;

/** The most panels at once: the person's number from one to six, else three. */
export function panelLimit(): number {
  try {
    const saved = localStorage.getItem(LIMIT_KEY);
    const n = saved !== null && /^\d$/.test(saved) ? Number(saved) : 0;
    return n >= 1 && n <= MOST_PANELS ? n : DEFAULT_PANELS;
  } catch {
    return DEFAULT_PANELS;
  }
}

export const usePanels = create<PanelsState>()((set, get) => ({
  list: [],
  open(note, block) {
    const key = panelKey(note);
    const have = get().list.find((p) => p.key === key);
    if (!have && get().list.length >= panelLimit()) return "full";
    set((s) =>
      have
        ? { list: s.list.map((p) => (p.key === key ? { ...p, path: note.path, collapsed: false, again: p.again + 1, ...(block ? { block, ask: p.ask + 1 } : {}) } : p)) }
        : { list: [...s.list, { key, path: note.path, ...(note.id ? { id: note.id } : {}), ...(block ? { block } : {}), ask: block ? 1 : 0, again: 0, collapsed: false }] },
    );
    return have ? "shown" : "opened";
  },
  close: (key) => set((s) => (s.list.some((p) => p.key === key) ? { list: s.list.filter((p) => p.key !== key) } : s)),
  toggle: (key) => set((s) => ({ list: s.list.map((p) => (p.key === key ? { ...p, collapsed: !p.collapsed } : p)) })),
  clear: () => set((s) => (s.list.length ? { list: [] } : s)),
}));

/** Opens the panel for a page (with the block it was asked about, if any). At the limit the person is told, plainly. */
export function openAiPanel(note: PageRef, block?: AskedBlock): "opened" | "shown" | "full" {
  const done = usePanels.getState().open(note, block);
  if (done === "full") useWorkspace.getState().toast(`${panelLimit()} AI panels are open, the most at once. Close one to open another.`);
  return done;
}

export const closeAiPanel = (key: string): void => usePanels.getState().close(key);
