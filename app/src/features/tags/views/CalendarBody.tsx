// A database's pages on a calendar: what they are, how one is made on a day,
// and, where none can have a day, one button that adds a date.

import { useMemo, useState, type ReactNode } from "react";

import { CalendarView, type CalendarScope } from "../../calendar/CalendarView";
import { dateItems } from "../../calendar/dates";
import { knowSchemas } from "../../calendar/use-data";
import { useWorkspace } from "../../workspace/store";
import { useTags } from "../store";
import { lacksDate, MissingDate } from "./missing";
import { useNewPage } from "./new-page";
import type { ViewProps } from "./types";

const NO_SCHEMAS: [] = [];

/** `missing` stands in for the button where no page can have a date, for a source that says it in its own words. */
export function CalendarBody({ missing, ...props }: ViewProps & { missing?: ReactNode }) {
  const { tag, schema, view, notes, add } = props;
  const make = useNewPage(props);
  // The database has the schemas already, so the pages stand on their days in the first drawing.
  useState(() => {
    const { client } = useWorkspace.getState();
    const { schemas } = useTags.getState();
    if (client && schemas) knowSchemas(client, schemas);
  });
  const date = view.date ?? (add ? schema?.properties.find((p) => p.type === "date")?.key : undefined);
  const scope = useMemo<CalendarScope>(() => ({ tag, date, notes, own: add !== undefined, add: (title, values) => make(title, values, true) }), [tag, date, notes, add, make]);
  // A page may have a well-known date, such as `due`, that the database does not describe.
  const none = useMemo(() => lacksDate(schema) && dateItems(notes, NO_SCHEMAS).length === 0, [schema, notes]);
  if (none) return missing ?? <MissingDate {...props} />;
  return <CalendarView scope={scope} />;
}
