import type { JSX } from "react";

import type { DialogProps } from "../dialogs/types.ts";
import { useUiState } from "../useUi.ts";
import { MakeBlock } from "./MakeBlock.tsx";
import { MakeChart } from "./MakeChart.tsx";
import { MakeFilled } from "./MakeFilled.tsx";
import { MakeMermaid } from "./MakeMermaid.tsx";
import { MakeTable } from "./MakeTable.tsx";

/** The window for what was asked for (`ui.openMake`): it is chosen, filled in and looked at here, and goes on the slide with "Insert". */
export function MakeDialog({ session, ui, onClose }: DialogProps): JSX.Element | null {
  const { make } = useUiState(ui);
  if (!make) return null;
  switch (make.kind) {
    case "chart":
      return <MakeChart session={session} chart={make.chart} onClose={onClose} />;
    case "table":
      return <MakeTable session={session} onClose={onClose} />;
    case "block":
      return <MakeBlock session={session} block={make.block} onClose={onClose} />;
    case "mermaid":
      return <MakeMermaid session={session} edit={make.edit} onClose={onClose} />;
    default:
      return <MakeFilled key={make.kind} session={session} kind={make.kind} onClose={onClose} />;
  }
}
