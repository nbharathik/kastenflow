// The Calendar's switches: Today and a period back or on, then Month, Week or
// Agenda. In the window they stand in the pane's row, outside the calendar
// itself, so what they need of a drag comes as props; a tag database's
// calendar has them in a small bar of its own.

import type { NoteMeta } from "../../lib/vault/types";
import { Menu } from "../../shell/Menu";
import { titleOf } from "../workspace/names";
import { Button, IconButton } from "../../ui/Button";
import { Segmented } from "../../ui/Segmented";
import type { CalendarActions } from "./actions";
import type { Mode } from "./layout";

const MODES: readonly { value: Mode; label: string }[] = [
  { value: "month", label: "Month" },
  { value: "week", label: "Week" },
  { value: "agenda", label: "Agenda" },
];

interface SwitchProps {
  mode: Mode;
  /** A tag database's calendar has no agenda. */
  scoped?: boolean;
  /** Something is being dragged: ‹ and › take it to the period before or after. */
  dragging: boolean;
  drag: Pick<CalendarActions, "dragStep" | "dragStepEnd" | "dragEnd">;
  onMode(mode: Mode): void;
  onStep(step: 1 | -1): void;
  onToday(): void;
}

export function Switches({ mode, scoped = false, dragging, drag, onMode, onStep, onToday }: SwitchProps) {
  const unit = mode === "week" ? "week" : "month";
  // A click turns the page, and so does a chip held over it.
  const step = (way: 1 | -1, label: string) => (
    <IconButton
      icon={way < 0 ? "chevron-left" : "chevron"}
      label={label}
      title={`${label} (${way < 0 ? "Page Up" : "Page Down"})`}
      className="kasten-cal-step"
      data-dragging={dragging ? "" : undefined}
      onClick={() => onStep(way)}
      onDragEnter={(event) => drag.dragStep(way, event)}
      onDragOver={(event) => drag.dragStep(way, event)}
      onDragLeave={drag.dragStepEnd}
      onDrop={(event) => {
        event.preventDefault();
        drag.dragEnd();
      }}
    />
  );
  return (
    <div className="kasten-cal-switches">
      {step(-1, `Previous ${unit}`)}
      <Button tone="quiet" title="Today (T)" onClick={onToday}>
        Today
      </Button>
      {step(1, `Next ${unit}`)}
      <Segmented label="Layout" value={mode} choices={scoped ? MODES.slice(0, 2) : MODES} onChange={onMode} />
    </div>
  );
}

/** A tag database's calendar names its period itself: the row above is the database's. */
export function SmallBar({ title, undated, open, ...switches }: SwitchProps & { title: string; undated: readonly NoteMeta[]; open: CalendarActions["open"] }) {
  return (
    <header className="kasten-cal-bar-small">
      <h1>{title}</h1>
      {undated.length > 0 && <Undated notes={undated} open={open} />}
      <Switches {...switches} scoped />
    </header>
  );
}
/** At most as many as a menu is good for. */
const LISTED = 50;

/** How many pages stand on no day: a press lists them, and one of them opens beside. */
function Undated({ notes, open }: { notes: readonly NoteMeta[]; open: CalendarActions["open"] }) {
  const items = notes.slice(0, LISTED).map((note) => ({ id: note.path, label: titleOf(note), onSelect: () => open(note.path, "peek-side") }));
  const more = notes.length - items.length;
  return (
    <Menu label="Pages without a date" align="left" buttonClass="kasten-cal-link" items={more > 0 ? [...items, { heading: `and ${more.toLocaleString()} more` }] : items}>
      {notes.length.toLocaleString()} without a date
    </Menu>
  );
}

/** Where the pages are while the period shown has none. */
export function AwayLine({ label, onGo }: { label: string; onGo(): void }) {
  return (
    <p className="kasten-cal-quiet">
      <button type="button" className="kasten-cal-link" onClick={onGo}>
        {label}
      </button>
    </p>
  );
}

