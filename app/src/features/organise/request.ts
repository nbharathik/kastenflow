// Asking for a project's plan to be shown: from the project's menus, the
// palette, the chat and Review. The dialog (OrganiseDialog.tsx) loads when a
// request is made.

import { create } from "zustand";

export interface OrganiseRequest {
  /** The project's folder name. */
  project: string;
  /** The waiting proposal whose plan is shown. Without one the rules make a plan. */
  proposal?: string;
  /** "tidy": the rules' plan. "ask": an agent's. */
  mode: "tidy" | "ask";
}

interface OrganiseState {
  request: OrganiseRequest | null;
  open(request: OrganiseRequest): void;
  close(): void;
}

export const useOrganise = create<OrganiseState>()((set) => ({
  request: null,
  open: (request) => set({ request }),
  close: () => set({ request: null }),
}));
