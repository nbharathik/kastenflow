// Which page the overview stands beside, for the one it marks as open. In a
// panel it is the page of that pane, whichever pane has the focus; anywhere
// else it is the page in front.

import { createContext, useContext } from "react";

import { useWorkspace } from "../../workspace/store";

export const OpenPage = createContext<string | null>(null);

export function useOpenPage(): string | null {
  const beside = useContext(OpenPage);
  const front = useWorkspace((s) => (s.place.view === "page" ? (s.place.path ?? null) : null));
  return beside ?? front;
}
