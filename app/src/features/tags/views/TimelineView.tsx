// The timeline view: pages along a scale of days in timeline/, placed by the
// view's start (and end) date property, or, without one, one button that adds
// them. Loaded on first use.

import "../../pages/editor/styles/tokens.css";
import "./timeline/timeline.css";
import "./timeline/timeline-bars.css";

import { useMemo, type ReactNode } from "react";

import { MissingDates } from "./missing";
import { keysOf } from "./timeline/items";
import { Timeline } from "./timeline/Timeline";
import type { ViewProps } from "./types";

/** `missing` stands in for the button where no page can have a date, for a source that says it in its own words. */
export function TimelineView({ missing, ...props }: ViewProps & { missing?: ReactNode }) {
  const { tag, schema, view, notes, onChange, label } = props;
  const keys = useMemo(() => keysOf(view, schema), [view, schema]);
  if (!keys) return missing ?? <MissingDates {...props} />;
  return <Timeline tag={tag} schema={schema} view={view} notes={notes} keys={keys} onChange={onChange} label={label} />;
}
