// What is at the foot of a day of the journal: what else happened that day. A
// page has nothing there. What there is to know about it, and what links to
// it, is in the panel beside it (panel/DetailsTab.tsx).

import type { NoteMeta } from "../../../lib/vault/types";
import { DayActivity } from "../../journal/DayActivity";
import { dayOfNote } from "../../journal/feed";

export function PageFooter({ note }: { note: NoteMeta }) {
  if (note.kind !== "journal") return null;
  return (
    <footer className="kasten-page-footer" aria-label="About this day">
      <DayActivity day={dayOfNote(note) ?? note.title} project={note.project} />
    </footer>
  );
}
