// Asking for the Automations view from anywhere (the palette, the Inbox,
// Home). Small, so that what asks does not bring the view with it.

import { create } from "zustand";

import { useWorkspace } from "../workspace/store";

interface Requests {
  /** The choice of a new automation is asked for. */
  making: boolean;
}

export const useAutomationRequests = create<Requests>(() => ({ making: false }));

/** Opens the view with the choice of what to start from. */
export function newAutomation(): void {
  useAutomationRequests.setState({ making: true });
  useWorkspace.getState().go({ view: "automations" });
}

/** Opens one automation, with its results and its history; without a path, the list. */
export function openAutomation(path?: string): void {
  useWorkspace.getState().go({ view: "automations", ...(path ? { path } : {}) });
}
