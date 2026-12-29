import type { Command } from "../commands/types.ts";
import { selectedElements } from "../session/scope.ts";
import type { EditorState } from "../session/types.ts";
import { sheetOf } from "./state.ts";

/** The one chart that is selected, unless it is locked. */
const chartIn = (state: EditorState) => {
  const [element, ...others] = selectedElements(state);
  return element?.type === "chart" && others.length === 0 && !element.locked ? element : null;
};

export const chartSheetCommands: Command[] = [
  {
    id: "chart.numbers",
    label: "Edit numbers",
    icon: "table",
    keys: ["Enter", "F2"],
    scope: "stage",
    enabled: (state) => chartIn(state) !== null,
    run: ({ session }) => {
      const chart = chartIn(session.state);
      if (chart) sheetOf(session).open(chart.id);
    },
  },
  {
    // Nothing changes until the person has seen the old numbers beside the new ones and says so.
    id: "chart.update",
    label: "Update numbers…",
    icon: "refresh-cw",
    enabled: (state) => chartIn(state)?.source?.kind === "table",
    run: ({ ui }) => ui.openDialog("chart-changes"),
  },
];
