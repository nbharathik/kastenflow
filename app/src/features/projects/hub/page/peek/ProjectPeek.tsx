// A project beside the list of projects: how it stands, what is next, and
// where the work was. It shows the project the list is on, and leaves the
// focus where it is.

import "../../../../dashboard/dashboard.css";
import "../../../../dashboard/tiles.css";
import "./peek.css";

import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";

import { nearDay } from "../../../../../lib/dates";
import { useToday } from "../../../../../lib/use-today";
import { openMenuHandlers } from "../../../../../shell/open-menu";
import { Button, IconButton } from "../../../../../ui/Button";
import { Icon } from "../../../../../ui/Icon";
import { IconOrEmoji } from "../../../../../ui/IconOrEmoji";
import { StatusButton } from "../../../../../ui/StatusMark";
import { lineIcon } from "../../../../../ui/glyph";
import { DeckMini } from "../../../../dashboard/NoteTiles";
import { useDecks } from "../../../../slides/store";
import { iconOf, startOf, titleOf } from "../../../../workspace/names";
import { howFrom, useWorkspace } from "../../../../workspace/store";
import { noteAt } from "../../../../workspace/tree";
import { openProjectIn } from "../../../panel/open";
import { SideFrame } from "../../../panel/SideFrame";
import { openTodo } from "../../../../dashboard/todo-actions";
import type { TaskItem } from "../../../tasks/model";
import { agoShort } from "../../hub-text";
import { AddStep } from "../AddStep";
import type { ProjectItem, RecentThing } from "../item";
import { openAsLeft, tabsLeft } from "../left-tabs";
import { startRemembering } from "../remember";
import { useSince, type Since } from "../since";
import { Standing } from "../StandingForm";
import { tickStep } from "../step-actions";
import { useTaskKeys } from "../use-task-keys";
import { usePapers } from "./papers";

const STEPS = 6;
const PAGES = 5;
const DECKS = 3;

const openPath = (path: string) => (event: MouseEvent) => useWorkspace.getState().openPath(path, howFrom(event));

function Part({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="kasten-hubpeek-part" aria-label={title}>
      <h3>
        {title}
        {count !== undefined && <span>{count}</span>}
      </h3>
      {children}
    </section>
  );
}

function Step({ step, today, onTick }: { step: TaskItem; today: string; onTick(): void }) {
  const late = step.due !== null && step.due < today;
  return (
    <li className="kasten-hubpeek-step">
      <StatusButton status={step.status} does={`Tick “${step.title}”`} onPress={onTick} />
      <button type="button" className="kasten-hubpeek-words" title={step.from ? `Open ${step.from}` : "Open this task"} onClick={(event) => (step.line ? openTodo(step.line, howFrom(event)) : openPath(step.path)(event))}>
        {step.title}
      </button>
      {step.due && (
        <time dateTime={step.due} data-late={late || undefined}>
          {nearDay(step.due, today)}
        </time>
      )}
    </li>
  );
}

const ICONS: Readonly<Record<string, string>> = { board: lineIcon("board"), deck: lineIcon("present"), diagram: lineIcon("diagram") };

/** Something that was worked on, with the words a page begins with. */
function Thing({ thing, now }: { thing: RecentThing; now: number }) {
  const note = useWorkspace((s) => noteAt(s.notes, thing.path));
  return (
    <button type="button" className="kasten-hubpeek-thing" onClick={openPath(thing.path)} {...openMenuHandlers(thing.path)}>
      <IconOrEmoji icon={note ? iconOf(note) : (ICONS[thing.kind] ?? lineIcon("page"))} />
      <span>
        <span className="kasten-hubpeek-name">{note ? titleOf(note) : thing.title}</span>
        {note?.excerpt && <span className="kasten-hubpeek-excerpt">{startOf(note)}</span>}
      </span>
      <time>{agoShort(thing.modified, now)}</time>
    </button>
  );
}

/** What agents did since the project was last looked at. */
function News({ since, now }: { since: Since; now: number }) {
  const [all, setAll] = useState(false);
  return (
    <Part title="Since you last looked">
      {since.list.slice(0, all ? undefined : PAGES).map((thing) => (
        <button key={`${thing.path} ${thing.did} ${thing.title}`} type="button" className="kasten-hubpeek-thing" onClick={openPath(thing.path)}>
          <IconOrEmoji icon={thing.did === "done" ? lineIcon("check") : (thing.icon ?? ICONS[thing.kind] ?? lineIcon("page"))} />
          <span>
            <span className="kasten-hubpeek-name">{thing.title}</span>
            <span className="kasten-hubpeek-excerpt">{`${thing.did === "added" ? "Added" : thing.did === "changed" ? "Changed" : "Done"} by ${thing.agents.join(", ")}`}</span>
          </span>
          <time>{agoShort(thing.at, now)}</time>
        </button>
      ))}
      {since.list.length > PAGES && (
        <button type="button" className="kasten-dash-more" onClick={() => setAll((a) => !a)}>
          {all ? "Show fewer" : `Show ${since.list.length - PAGES} more`}
        </button>
      )}
    </Part>
  );
}

function Body({ item }: { item: ProjectItem }) {
  const { folder, title, steps, standing } = item;
  const today = useToday();
  const keys = useTaskKeys();
  const [all, setAll] = useState(false);
  const project = useMemo(() => ({ path: item.s.path, title }), [item.s.path, title]);
  const decks = useDecks((s) => s.list);
  const mine = useMemo(() => decks.filter((d) => d.project === folder).sort((a, b) => b.modified - a.modified).slice(0, DECKS), [decks, folder]);
  const things = item.recent.filter((r) => r.kind !== "deck").slice(0, PAGES);
  const papers = usePapers(folder);
  const now = Date.now();
  const only = useMemo(() => [item], [item]);
  const news = useSince(only).get(folder);
  return (
    <div className="kasten-hubpeek">
      {item.need && <p className="kasten-hubpeek-need">{item.need.text}</p>}
      <Standing project={project} standing={standing} />
      <Part title="Next steps" count={steps.length || undefined}>
        {steps.length > 0 && (
          <ul>
            {steps.slice(0, all ? undefined : STEPS).map((step) => (
              <Step key={step.id} step={step} today={today} onTick={() => void tickStep(step, keys)} />
            ))}
          </ul>
        )}
        {steps.length > STEPS && (
          <button type="button" className="kasten-dash-more" onClick={() => setAll((a) => !a)}>
            {all ? "Show fewer" : `Show ${steps.length - STEPS} more`}
          </button>
        )}
        <AddStep folder={folder} title={title} placeholder={steps.length > 0 ? "Add a step" : "Add the next step"} />
      </Part>
      {news && <News since={news} now={now} />}
      {things.length > 0 && (
        <Part title="Worked on last">
          {things.map((thing) => (
            <Thing key={thing.path} thing={thing} now={now} />
          ))}
        </Part>
      )}
      {mine.length > 0 && (
        <Part title="Decks">
          <div className="kasten-minis">
            {mine.map((deck) => (
              <DeckMini key={deck.path} deck={deck} />
            ))}
          </div>
        </Part>
      )}
      {papers.length > 0 && (
        <Part title="Papers" count={papers.length}>
          {papers.slice(0, PAGES).map((paper) => (
            <button key={paper.path} type="button" className="kasten-hubpeek-thing" onClick={openPath(paper.path)}>
              <Icon name="book" className="size-4" />
              <span>
                <span className="kasten-hubpeek-name">{paper.title}</span>
              </span>
              {paper.where && <time>{paper.where}</time>}
            </button>
          ))}
        </Part>
      )}
    </div>
  );
}

export function ProjectPeek({ item, onClose }: { item: ProjectItem; onClose(): void }) {
  useEffect(() => void startRemembering(), []);
  const { folder, title, s } = item;
  const project = { path: s.path };
  const left = tabsLeft(folder).length > 0;
  return (
    <SideFrame
      follows
      label={`Beside: ${title}`}
      onClose={onClose}
      bar={
        <>
          <button type="button" className="kasten-peek-title kasten-projpanel-name" title="Open the project's page" onClick={openPath(s.path)}>
            <IconOrEmoji icon={s.icon ?? lineIcon("project")} />
            <span>{title}</span>
          </button>
          {left && (
            <Button size="sm" onClick={() => openAsLeft(item)}>
              Open as I left it
            </Button>
          )}
          <IconButton icon="expand" size="sm" label="Open the overview" onClick={(event) => openProjectIn(project, "full", howFrom(event))} />
          <IconButton icon="close" size="sm" label="Close" onClick={onClose} />
        </>
      }
    >
      <Body key={folder} item={item} />
    </SideFrame>
  );
}
