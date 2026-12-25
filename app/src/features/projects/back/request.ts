// Asking for "Take back to a day…" on a project: from its card and its row in
// the sidebar. The dialog (ProjectBackDialog.tsx) loads when a request is made.

import { createElement } from "react";
import { create } from "zustand";

import { inTauri } from "../../../lib/api";
import { Icon } from "../../../ui/Icon";
import type { MenuItem } from "../../../shell/menu-types";

interface BackRequestState {
  /** The folder under `projects/` the dialog is wanted for. */
  project: string | null;
  close(): void;
}

export const useBackRequest = create<BackRequestState>()((set) => ({ project: null, close: () => set({ project: null }) }));

/** The menu's item; the browser preview has no history to go back in. */
export function backItem(project: string | null | undefined): MenuItem[] {
  if (!project || !inTauri()) return [];
  return [{ label: "Take back to a day…", icon: createElement(Icon, { name: "history", className: "size-4" }), onSelect: () => useBackRequest.setState({ project }) }];
}
