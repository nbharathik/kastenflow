import { memo, useMemo, useRef, useState, useSyncExternalStore, type DragEvent, type ReactNode } from "react";

import { relativeTime } from "../../lib/dates";
import type { DeckInfo } from "../../lib/vault/types";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Row, tipIfCut, useRowState } from "../../ui/Row";
import { useRowList } from "../../ui/RowList";
import { HiddenMark } from "../hidden-from-ai/HiddenMark";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { deckAiSource } from "./ai-status";
import { DeckThumb } from "./DeckThumb";
import { DeckName } from "./DeckName";
import { findDeckNotes, openDeckNotes } from "./deck-notes";
import { useDeckPreview } from "./previews";
import { useInView } from "./use-in-view";

export const slidesOf = (count: number): string => (count === 1 ? "1 slide" : `${count.toLocaleString()} slides`);

const SAYS = { working: "The assistant is working on it", paused: "The assistant paused and can go on", failed: "The assistant's last request failed", idle: "" } as const;

/** What a card or a row of the Slides home is drawn from. The functions stay the same from one draw to the next, so only what changed is drawn again. */
export interface DeckItemProps {
  info: DeckInfo;
  /** The name of its project. */
  project: string | null;
  /** It is open in a tab. */
  open: boolean;
  /** Its name is being typed. */
  naming: boolean;
  onNamed(info: DeckInfo, title: string | null): void;
  onMenu(path: string, at: { x: number; y: number }): void;
  onDrag(path: string, event: DragEvent): void;
}

/** The picture of a deck's first slide, drawn only while it is near the window. */
function CardThumb({ info }: { info: DeckInfo }) {
  const box = useRef<HTMLSpanElement>(null);
  const near = useInView(box);
  // The file is read once the card has been near; the picture is drawn only while it is, so a long list holds few slides at a time.
  const [seen, setSeen] = useState(false);
  if (near && !seen) setSeen(true);
  const deck = useDeckPreview(info, seen);
  return (
    <span ref={box} data-thumb={near ? "drawn" : "waiting"} className="sh-thumb">
      {near ? <DeckThumb deck={deck} frame="fill" /> : null}
    </span>
  );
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

function openNotes({ path, title }: DeckInfo): void {
  void openDeckNotes(path, title).catch((error: unknown) => useWorkspace.getState().toast(error instanceof Error ? error.message : String(error), "failed"));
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

function Actions({ info, starred, notes, onMenu }: { info: DeckInfo; starred: boolean; notes: boolean; onMenu: DeckItemProps["onMenu"] }): ReactNode {
  return (
    <>
      <IconButton icon="notebook" size="sm" label={notes ? "Deck notes" : "Start deck notes"} onClick={() => openNotes(info)} />
      <IconButton
        icon="star"
        size="sm"
        label={starred ? "Remove from Favourites" : "Add to Favourites"}
        iconClass={starred ? "size-[15px] fill-current text-favourite" : undefined}
        onClick={() => usePrefs.getState().toggleFavourite(info.path)}
      />
      <IconButton
        icon="more"
        size="sm"
        label={`More for ${info.title}`}
        aria-haspopup="menu"
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          onMenu(info.path, { x: box.left, y: box.bottom + 4 });
        }}
      />
    </>
  );
}

const agoOf = (info: DeckInfo) => (typeof info.modified === "number" ? relativeTime(info.modified) : "");

/** One deck as a card: its first slide, its name, and under it how many slides, its project and when it was edited last. */
export const DeckCard = memo(function DeckCard({ info, project, open, naming, onNamed, onMenu, onDrag }: DeckItemProps) {
  const keys = useRowList()?.keys;
  const { current, picked } = useRowState(info.path);
  const starred = usePrefs((s) => s.favourites.includes(info.path));
  const notes = useHasNotes(info);
  const assistant = useAssistant(info.path);
  const facts = info.problem ? "Cannot be read" : assistant || [slidesOf(info.slides), project].filter(Boolean).join(" · ");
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
        <CardThumb info={info} />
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
      </span>
      <span role="gridcell" className="sh-actions">
        <Actions info={info} starred={starred} notes={notes} onMenu={onMenu} />
      </span>
    </div>
  );
});

/** The same deck as one line of a list. */
export const DeckRow = memo(function DeckRow({ info, project, open, naming, onNamed, onMenu, onDrag }: DeckItemProps) {
  const starred = usePrefs((s) => s.favourites.includes(info.path));
  const notes = useHasNotes(info);
  const assistant = useAssistant(info.path);
  const facts = info.problem ? [<span key="problem" className="text-danger">Cannot be read</span>] : [assistant, project, slidesOf(info.slides)].filter(Boolean);
  return (
    <Row
      id={info.path}
      title={info.title}
      draggable={!naming}
      onDragStart={(event) => onDrag(info.path, event)}
      mark={<CardThumb info={info} />}
      facts={[...facts, <span key="ago">{agoOf(info)}</span>]}
      actions={<Actions info={info} starred={starred} notes={notes} onMenu={onMenu} />}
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
