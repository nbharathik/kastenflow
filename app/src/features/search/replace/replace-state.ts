// "Replace in many pages…": whether its dialog is open, and for which place.
// Tiny on purpose: the palette and the shell read it at start-up, and the
// dialog itself is loaded when it is first shown.

import { create } from "zustand";

import type { ReplaceScope } from "../../../lib/vault/replace-types";
import { currentProject } from "../../projects/overview/open";
import { useWorkspace } from "../../workspace/store";

interface ReplaceManyState {
  request: { scope: ReplaceScope } | null;
  close(): void;
}

export const useReplaceMany = create<ReplaceManyState>()((set) => ({
  request: null,
  close: () => set({ request: null }),
}));

/** Opens the dialog on the project of the page in front, else on the whole vault. */
export function replaceInMany(): void {
  const { place, notes } = useWorkspace.getState();
  const slug = currentProject(place, notes)?.project;
  useReplaceMany.setState({ request: { scope: slug ? { kind: "project", slug } : { kind: "vault" } } });
}
