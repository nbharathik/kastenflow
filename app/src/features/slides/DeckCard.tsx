import type { Deck } from "@kasten-slides/wasm";
import { memo, useMemo, useState, useSyncExternalStore, type DragEvent } from "react";

import { relativeTime } from "../../lib/dates";
import type { DeckInfo } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { Row, tipIfCut, useRowState } from "../../ui/Row";
import { useRowList } from "../../ui/RowList";
import { HiddenMark } from "../hidden-from-ai/HiddenMark";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { deckAiSource } from "./ai-status";
import { CardActions } from "./cards/CardActions";
import { CardPicture } from "./cards/CardPicture";
import { useMarks } from "./cards/marks";
import { useMinutes } from "./cards/minutes";
import { useWaiting } from "./cards/waiting";
import { WaitingLine } from "./cards/WaitingLine";
import { DeckName } from "./DeckName";
import { findDeckNotes } from "./deck-notes";

export const slidesOf = (count: number): string => (count === 1 ? "1 slide" : `${count.toLocaleString()} slides`);

const SAYS = { working: "The assistant is working on it", paused: "The assistant paused and can go on", failed: "The assistant's last request failed", idle: "" } as const;

/** What a card or a row of the Slides home is drawn from. The functions stay the same from one draw to the next, so only what changed is drawn again. */
export interface DeckItemProps {
  info: DeckInfo;
  /** The name of its project. */
  project: string | null;
  /** It is open in a tab. */
  open: boolean;
  /** The day its talk is given, in words: "talk given on 12 December". */
  given?: string | undefined;
  /** Its name is being typed. */
  naming: boolean;
  onNamed(info: DeckInfo, title: string | null): void;
  onMenu(path: string, at: { x: number; y: number }): void;
  onDrag(path: string, event: DragEvent): void;
}

/** What the assistant is doing with the deck, in words; empty when nothing. */
function useAssistant(path: string): string {
  const source = useMemo(() => deckAiSource(path), [path]);
  return SAYS[useSyncExternalStore(source.subscribe, source.current)];
}

/** Whether the deck has a page of notes. */
function useHasNotes({ path, title }: DeckInfo): boolean {
  const notes = useWorkspace((s) => s.notes);
  return useMemo(() => findDeckNotes(path, title, notes) !== null, [path, title, notes]);
}

/** What stays in sight beside the name: that it is hidden from AI, open, starred, has notes. */
function Marks({ path, open, starred, notes }: { path: string; open: boolean; starred: boolean; notes: boolean }) {
  return (
    <>
      <HiddenMark path={path} />
      {notes && (
        <span role="img" aria-label="Has notes" className="shrink-0 text-muted">
          <Icon name="notebook" className="size-3.5" />
        </span>
      )}
      {starred && (
        <span role="img" aria-label="Favourite" className="shrink-0 text-favourite">
          <Icon name="star" className="size-3.5 fill-current" />
        </span>
      )}
      {open && <span className="sh-open">Open</span>}
    </>
  );
}

const agoOf = (info: DeckInfo) => (typeof info.modified === "number" ? relativeTime(info.modified) : "");

/**
 * One deck as a card: the slide it was left at, its name, and under it how many slides, how long, and when it was edited last. The line
 * below that says what waits, its project, and whether it is on the web, changed by an agent or given as a talk.
 */
export const DeckCard = memo(function DeckCard({ info, project, open, given, naming, onNamed, onMenu, onDrag }: DeckItemProps) {
  const keys = useRowList()?.keys;
  const { current, picked } = useRowState(info.path);
  const starred = usePrefs((s) => s.favourites.includes(info.path));
  const notes = useHasNotes(info);
  const assistant = useAssistant(info.path);
  const [deck, setDeck] = useState<Deck | null>(null);
  const minutes = useMinutes(deck);
  const waiting = useWaiting(info, deck);
  const about = [project, ...useMarks(info.path, given)].filter(Boolean).join(" · ");
  const facts = info.problem ? "Cannot be read" : assistant || [slidesOf(info.slides), minutes].filter(Boolean).join(" · ");
  return (
    <div
      id={keys?.domId(info.path)}
      role="row"
      data-row={info.path}
      data-flip={info.path}
      data-card=""
      data-current={current ? "" : undefined}
      data-picked={picked ? "" : undefined}
      aria-selected={picked}
      aria-rowindex={(keys?.drawn.at.get(info.path) ?? 0) + 1}
      draggable={!naming}
      onDragStart={(event) => onDrag(info.path, event)}
      onPointerEnter={tipIfCut}
      className="sh-card"
    >
      <span role="gridcell" className="sh-picture">
        <CardPicture info={info} leafs onDeck={setDeck} />
      </span>
      <span role="gridcell" className="sh-pick" data-pick="">
        <span role="checkbox" aria-checked={picked} aria-label={`Pick ${info.title}`} className="sh-check">
          <Icon name="check" className="size-3" strokeWidth={3} />
        </span>
      </span>
      <span role="gridcell" className="sh-text">
        {naming ? (
          <DeckName info={info} onDone={onNamed} />
        ) : (
          <span className="sh-line">
            <span className="sh-title" data-cuts="">
              {info.title}
            </span>
            <Marks path={info.path} open={open} starred={starred} notes={notes} />
          </span>
        )}
        <span className="sh-line text-12 text-muted">
          <span className={`min-w-0 flex-1 truncate ${info.problem ? "text-danger" : ""}`} title={info.problem ?? undefined} data-cuts={info.problem ? undefined : ""}>
            {facts}
          </span>
          <span className="shrink-0">{agoOf(info)}</span>
        </span>
        <span className="sh-line text-12 text-muted">
          {waiting && <WaitingLine info={info} waiting={waiting} />}
          {about && (
            <span className="min-w-0 flex-1 truncate" data-cuts="">
              {waiting ? `· ${about}` : about}
            </span>
          )}
        </span>
      </span>
      <span role="gridcell" className="sh-actions">
        <CardActions info={info} starred={starred} notes={notes} onMenu={onMenu} />
      </span>
    </div>
  );
});

/** The same deck as one line of a list. */
export const DeckRow = memo(function DeckRow({ info, project, open, given, naming, onNamed, onMenu, onDrag }: DeckItemProps) {
  const starred = usePrefs((s) => s.favourites.includes(info.path));
  const notes = useHasNotes(info);
  const assistant = useAssistant(info.path);
  const [deck, setDeck] = useState<Deck | null>(null);
  const minutes = useMinutes(deck);
  const waiting = useWaiting(info, deck);
  const marks = useMarks(info.path, given);
  const facts = info.problem ? [<span key="problem" className="text-danger">Cannot be read</span>] : [waiting && <WaitingLine key="waits" info={info} waiting={waiting} />, assistant, ...marks, project, minutes, slidesOf(info.slides)].filter(Boolean);
  return (
    <Row
      id={info.path}
      title={info.title}
      draggable={!naming}
      onDragStart={(event) => onDrag(info.path, event)}
      mark={<CardPicture info={info} onDeck={setDeck} />}
      facts={[...facts, <span key="ago">{agoOf(info)}</span>]}
      actions={<CardActions info={info} starred={starred} notes={notes} onMenu={onMenu} />}
    >
      {naming ? (
        <DeckName info={info} onDone={onNamed} />
      ) : (
        <span className="sh-line">
          <span className="truncate">{info.title}</span>
          <Marks path={info.path} open={open} starred={starred} notes={notes} />
        </span>
      )}
    </Row>
  );
});
