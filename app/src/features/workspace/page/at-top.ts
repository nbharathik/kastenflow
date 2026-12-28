// What is added at the top of a page: an icon, a cover, a property or a tag.
// The page's menu and the palette ask for it here, and the page takes it as if
// it had been added over its title.

import { useCallback, useEffect, useState } from "react";
import { create } from "zustand";

import type { NoteMeta } from "../../../lib/vault/types";
import type { Adding } from "../../panel/properties/PropertiesGroup";
import { useWorkspace } from "../store";

export type TopPart = "icon" | "cover" | "property" | "tag";

const useAsked = create<{ path: string; part: TopPart } | null>(() => null);

/** Whether a page has a top to add to: a day of the journal has only its text. */
export const hasTop = (note: Pick<NoteMeta, "kind">): boolean => note.kind !== "journal";

/** Asks the page at `path`, open in the pane in use, to add `part`. */
export const addAtTop = (path: string, part: TopPart): void => useAsked.setState({ path, part }, true);

interface AtTop {
  /** The property or tag that is being added. */
  adding: Adding;
  onAdding(adding: Adding): void;
  /** The icon or cover that was asked for. */
  dress: "icon" | "cover" | null;
  onDressed(): void;
}

/** What is being added to the page at `path`, by itself or as it was asked for; `ready` brings what is written into view first.
 * `takes`: it is the page of its pane, not one in a peek or on the side stack. */
export function useAtTop(path: string, paneId: string, takes: boolean, ready: () => void): AtTop {
  const [part, setPart] = useState<TopPart | null>(null);
  const asked = useAsked((s) => (s?.path === path ? s.part : null));
  useEffect(() => {
    // Two panes may show the page: the one in use takes it.
    if (!asked || !takes || useWorkspace.getState().layout.focus !== paneId) return;
    useAsked.setState(null, true);
    ready();
    setPart(asked);
  }, [asked]);
  const onAdding = useCallback((adding: Adding) => setPart(adding), []);
  const onDressed = useCallback(() => setPart(null), []);
  return { adding: part === "property" || part === "tag" ? part : null, onAdding, dress: part === "icon" || part === "cover" ? part : null, onDressed };
}
