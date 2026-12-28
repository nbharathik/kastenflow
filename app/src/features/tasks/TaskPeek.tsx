// The task beside the list: a small bar, what it is, its status, day and
// place, and then the page it is, or the page it is written in.

import { useEffect, useRef } from "react";

import { IconButton } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { lineIcon } from "../../ui/glyph";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { SideEdge } from "../../ui/SideEdge";
import { STATUS_NAMES, StatusMark } from "../../ui/StatusMark";
import { howFrom, useWorkspace } from "../workspace/store";
import { LazyNotePage } from "../workspace/page/LazyNotePage";
import type { TaskEntry } from "./entries";

type At = { x: number; y: number };

interface Props {
  entry: TaskEntry;
  /** Its place in the list, from 1, and how many there are. */
  place: number;
  of: number;
  /** The name of its project, or where it is without one. */
  where: string;
  onClose(): void;
  onStep(by: 1 | -1): void;
  onStatus(at: At): void;
  onDay(day: string | null): void;
  onMenu(at: At): void;
}

/** Under the button that was pressed. */
const under = (el: HTMLElement): At => {
  const box = el.getBoundingClientRect();
  return { x: box.left, y: box.bottom + 4 };
};

export function TaskPeek({ entry, place, of, where, onClose, onStep, onStatus, onDay, onMenu }: Props) {
  const client = useWorkspace((s) => s.client);
  const { openPath } = useWorkspace.getState();
  const panel = useRef<HTMLElement>(null);
  const project = entry.where.startsWith("project:") ? `projects/${entry.where.slice("project:".length)}/_project.md` : null;
  // Escape from anywhere in it goes back to the list; what is open in the page takes it first.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      close.current();
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, []);
  return (
    <aside ref={panel} className={`kasten-task-peek${entry.note ? " is-page" : ""}`} aria-label={`Beside the list: ${entry.name}`}>
      <header className="kasten-task-peek-bar">
        <IconButton icon="peek-close" label="Close" size="sm" onClick={onClose} />
        <IconButton icon="expand" label="Open as full page" size="sm" onClick={(event) => openPath(entry.path, howFrom(event))} />
        <IconButton icon="chevron-up" label="The one above" size="sm" disabled={place <= 1} onClick={() => onStep(-1)} />
        <IconButton icon="chevron-down" label="The one below" size="sm" disabled={place >= of} onClick={() => onStep(1)} />
        <span className="kasten-task-peek-place">{place > 0 && `${place.toLocaleString()} of ${of.toLocaleString()}`}</span>
        <IconButton icon="more" label="More" size="sm" aria-haspopup="menu" onClick={(event) => onMenu(under(event.currentTarget))} />
      </header>
      <div className="kasten-task-peek-body">
        <h2 className="kasten-task-peek-title">{entry.name}</h2>
        <dl className="kasten-task-peek-facts">
          <div>
            <dt>Status</dt>
            <dd>
              <button type="button" aria-haspopup="menu" className="kasten-task-peek-value" onClick={(event) => onStatus(under(event.currentTarget))}>
                <StatusMark status={entry.status} label="" />
                {typeof entry.note?.props.status === "string" && entry.note.props.status ? entry.note.props.status : STATUS_NAMES[entry.status]}
              </button>
            </dd>
          </div>
          <div>
            <dt>Due</dt>
            <dd>
              <DateField key={entry.id} label="Due" value={entry.due ?? ""} onChange={onDay} placeholder="No day" className="kasten-task-peek-value" />
            </dd>
          </div>
          <div>
            <dt>{project ? "Project" : "Place"}</dt>
            <dd>
              <button type="button" className="kasten-task-peek-value" onClick={(event) => openPath(project ?? entry.path, howFrom(event))}>
                <IconOrEmoji icon={lineIcon(project ? "folder" : entry.where === "journal" ? "journal" : "page")} />
                <span>{where}</span>
              </button>
            </dd>
          </div>
        </dl>
        {client && <LazyNotePage key={entry.path} client={client} path={entry.path} peek linksOpen="peek" />}
      </div>
      <SideEdge of="task" label="Resize the task" edge="left" min={340} max={1000} rest={320} />
    </aside>
  );
}
