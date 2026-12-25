import { useDiagrams } from "../../features/diagrams/store";
import type { PluginTreeRows } from "../../plugins/types";

/** The diagrams in the sidebar's tree: for the draw.io plugin, and while it is off. */
export const DIAGRAM_ROWS: PluginTreeRows = {
  kind: "diagrams",
  icon: "diagram",
  noun: "diagram",
  owns: (path) => path.endsWith(".drawio"),
  files: () => useDiagrams.getState().list,
  subscribe: (heard) => useDiagrams.subscribe(heard),
};
