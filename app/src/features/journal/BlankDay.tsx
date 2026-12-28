// A day nobody wrote in: its date, and a way to start. The page is made only
// then, so looking back through days (in the journal, or at a day picked on
// the calendar) leaves no empty files.

import "./blank-day.css";

import { useRef } from "react";

import { longDay } from "../../lib/dates";
import { useTitleInSight } from "../../shell/pane-bar";
import { Button } from "../../ui/Button";
import { pageFontSize } from "../workspace/page/text-size";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";

interface BlankDayProps {
  day: string;
  /** The folder of the project whose journal it is; none for the vault's own. */
  project?: string | null;
  /** Hears where the page was made, once it is. */
  onMade?: (path: string) => void;
}

export function BlankDay({ day, project = null, onMade }: BlankDayProps) {
  const title = useRef<HTMLHeadingElement>(null);
  useTitleInSight(title);
  // Laid out like the page it will become: the width preference decides the column, the size preference its text.
  const width = usePrefs((s) => s.pageWidth);
  const size = usePrefs((s) => s.textSize);
  return (
    <div className={`kasten-journal-blank${width === "full" ? " is-full-width" : width === "wide" ? " is-wide" : ""}`} style={{ fontSize: pageFontSize(size) }}>
      <div className="kasten-page-column">
        <h1 ref={title}>{longDay(day)}</h1>
        <p>Nothing was written on this day.</p>
        <Button
          icon="compose"
          onClick={() =>
            void useWorkspace
              .getState()
              .ensureJournal(day, project)
              .then((path) => path && onMade?.(path))
          }
        >
          Write in this day
        </Button>
      </div>
    </div>
  );
}
