// The kanban view: the board in kanban/, grouped by the view's select property
// (else the tag's first), or, without one, one button that adds it.

import "../../pages/editor/styles/tokens.css";
import "./list/list.css";
import "./kanban/board.css";
import "./kanban/cards.css";

import type { ReactNode } from "react";

import { groupDef } from "../model";
import { Board } from "./kanban/Board";
import { MissingStatus } from "./missing";
import type { ViewProps } from "./types";

/** `missing` stands in for the button where there is nothing to group by, for a source that says it in its own words. */
export function KanbanView({ missing, ...props }: ViewProps & { missing?: ReactNode }) {
  const def = groupDef(props.view, props.schema);
  if (!def) return missing ?? <MissingStatus {...props} />;
  return <Board {...props} def={def} />;
}
