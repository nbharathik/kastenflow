import "./talk-day.css";

import { type KeyboardEvent, memo, useCallback, useMemo, useRef, useState } from "react";

import { useCalmOrder } from "../../../lib/calm-order";
import { useToday } from "../../../lib/use-today";
import type { DeckInfo } from "../../../lib/vault/types";
import type { MenuEntry } from "../../../shell/menu-types";
import { openEntries } from "../../../shell/open-menu";
import { PointMenu } from "../../../shell/PointMenu";
import { Button, IconButton } from "../../../ui/Button";
import { Icon, type IconName } from "../../../ui/Icon";
import { Row, useRowState } from "../../../ui/Row";
import { RowList, useRowList } from "../../../ui/RowList";
import { useListKeys } from "../../../ui/useListKeys";
import { howFrom } from "../../workspace/store";
import { CardActions, ShowActions } from "../cards/CardActions";
import { presentDeckAt, rehearseDeck } from "../cards/deck-show";
import { leafThrough } from "../cards/leaf";
import { LeafPlace } from "../cards/LeafPanel";
import { useShowKeys } from "../cards/show-keys";
import { DeckThumb } from "../DeckThumb";
import { useDeckPreview } from "../previews";
import { continueDeck } from "../return-to-slides";
import { useDecks } from "../store";
import { useInView } from "../use-in-view";
import { talkDayRows } from "./ask";
import { useChecked } from "./checked";
import { handInFile, saveTalkFile } from "./deeds";
import { comingTalks, type Talk, useFactsOf } from "./facts";
import { useLastRehearsal } from "./rehearsed";
import { type KeepsGiven, TalkDayHost } from "./TalkDayHost";
import { awayWords, findingsWords, handInWords, lengthWords, placeWords, rehearsedWords } from "./words";

const icon = (name: IconName) => <Icon name={name} className="size-4" />;
const idOf = ({ info }: Talk) => info.path;
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** Everything that can be done with a coming talk, for its menu. */
function menuOf({ info }: Talk): MenuEntry[] {
  return [
    ...openEntries(info.path, { go: (how) => continueDeck(info.path, how === "full" ? "here" : how), keys: { open: "Enter" } }),
    "divider",
    { label: "Rehearse", icon: icon("clock"), hint: "R", onSelect: () => void rehearseDeck(info.path) },
    { label: "Present", icon: icon("present"), hint: "P", onSelect: () => void presentDeckAt(info.path) },
    { label: "Save a handout", icon: icon("download"), onSelect: () => void saveTalkFile(info, "handout") },
    { label: "Save as PDF", icon: icon("download"), onSelect: () => void saveTalkFile(info, "pdf") },
    "divider",
    ...talkDayRows(info),
  ];
}

interface Props extends KeepsGiven {
  /** The decks as the page has them, those kept from last time too. */
  decks: readonly DeckInfo[];
  /** `/` pressed in the section. */
  onFilter?(): void;
  /** The arrows went past the section's first or last line, for the page to go on in the section before or after it. */
  onLeave?(to: "up" | "down"): void;
}

/**
 * The talks that are coming, the next one large. The section is there only while a deck has a day today or later, and goes by itself once the
 * day is over. The window for setting a day is here too, as it is asked for from every deck's menu: keep this mounted without a talk as well.
 */
export function NextTalk({ decks, onFilter, onLeave, ...keeps }: Props) {
  const list = useDecks((s) => s.list);
  const loaded = useDecks((s) => s.loaded);
  const facts = useFactsOf(list, loaded);
  const today = useToday();
  const talks = useMemo(() => comingTalks(decks, facts, today), [decks, facts, today]);
  return (
    <>
      {talks.length > 0 && <Coming talks={talks} today={today} onFilter={onFilter} onLeave={onLeave} />}
      <TalkDayHost {...keeps} />
    </>
  );
}

function Coming({ talks: now, today, onFilter, onLeave }: { talks: readonly Talk[]; today: string; onFilter: Props["onFilter"]; onLeave: Props["onLeave"] }) {
  const { rows: talks, section } = useCalmOrder(now, idOf);
  const ids = useMemo(() => talks.map(idOf), [talks]);
  const byPath = useMemo(() => new Map(talks.map(({ info }) => [info.path, info])), [talks]);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const onMenu = useCallback((id: string, at: { x: number; y: number }) => setMenu({ id, ...at }), []);
  const asked = menu && talks.find((talk) => idOf(talk) === menu.id);
  const keys = useListKeys({
    rows: ids,
    onOpen: (id, event) => continueDeck(id, howFrom(event)),
    onTick: ([id]) => leafThrough(id, keys),
    onMenu,
    ...(onFilter ? { onFilter } : {}),
    textOf: (id) => talks.find((talk) => idOf(talk) === id)?.info.title ?? "",
  });
  useShowKeys(keys);
  const onKeyDown = (event: KeyboardEvent) => {
    if (!onLeave || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !(event.target as HTMLElement).hasAttribute("data-list-keys")) return;
    const at = ids.indexOf(keys.state.current ?? "");
    const to = event.key === "ArrowUp" && at <= 0 ? "up" : event.key === "ArrowDown" && at === ids.length - 1 ? "down" : null;
    if (!to) return;
    // Before the list's own keys, which would stay here.
    event.preventDefault();
    onLeave(to);
  };
  const [first, ...others] = talks;
  if (!first) return null;
  return (
    <section ref={section} aria-label="The next talk" className="td-section" onKeyDown={onKeyDown}>
      <h2 className="td-head">The next talk</h2>
      <RowList label="Coming talks" keys={keys} className="td-list">
        <LargeTalk key={first.info.path} talk={first} today={today} onMenu={(at) => setMenu({ id: first.info.path, ...at })} />
        {others.map((talk) => (
          <Row key={talk.info.path} id={talk.info.path} title={talk.info.title} facts={[placeWords(talk.talk, today), capital(awayWords(talk.talk.day, today))].filter(Boolean)} actions={
              <>
                <ShowActions info={talk.info} brief />
                <CardActions info={talk.info} onMenu={onMenu} />
              </>
            }
          />
        ))}
      </RowList>
      <LeafPlace keys={keys} byPath={byPath} />
      {menu && asked && <PointMenu x={menu.x} y={menu.y} label={`More for ${asked.info.title}`} items={menuOf(asked)} onClose={() => setMenu(null)} />}
    </section>
  );
}

const LargeTalk = memo(function LargeTalk({ talk: { info, talk }, today, onMenu }: { talk: Talk; today: string; onMenu(at: { x: number; y: number }): void }) {
  const box = useRef<HTMLSpanElement>(null);
  const near = useInView(box);
  const deck = useDeckPreview(info, near);
  const keys = useRowList()?.keys;
  const { current } = useRowState(info.path);
  const run = useLastRehearsal(info);
  const { checked, failed, again } = useChecked(info, run);
  // Of a deck that was never looked at nothing is said yet: "to fill" would be wrong a moment later.
  const length = checked && lengthWords(checked.takes, talk.minutes);
  const where = placeWords(talk, today);
  return (
    <div id={keys?.domId(info.path)} role="row" data-row={info.path} data-current={current ? "" : undefined} aria-rowindex={1} className="td-large">
      <span ref={box} role="presentation" className="td-slide">
        <DeckThumb deck={deck} />
      </span>
      <div role="gridcell" className="td-says">
        <span className="td-title" title={info.title}>
          {info.title}
        </span>
        <span className="td-when">
          <b>{capital(awayWords(talk.day, today))}</b>
          {where && `, ${where}`}
        </span>
        <span className="td-fact">
          {length && <span className={length.over ? "is-over" : undefined}>{length.text}. </span>}
          {rehearsedWords(run, today)}
        </span>
        {/* The line is kept while it is not known, so that the buttons under it stay where they are. */}
        <span className="td-fact">
          {failed ? (
            <>
              The slides could not be looked at: {failed}{" "}
              <button type="button" tabIndex={-1} className="td-again" onClick={again}>
                Try again
              </button>
            </>
          ) : checked ? (
            findingsWords(checked.found) || "Nothing found to put right"
          ) : (
            "\u00a0"
          )}
        </span>
        {talk.handIn && <span className="td-fact">{handInWords(talk.handIn, today, checked?.mark ?? null)}</span>}
      </div>
      <div role="gridcell" className="td-buttons">
        <Button size="sm" tabIndex={-1} icon="clock" onClick={() => void rehearseDeck(info.path)}>
          Rehearse
        </Button>
        <Button size="sm" tabIndex={-1} icon="present" onClick={() => void presentDeckAt(info.path)}>
          Present
        </Button>
        <Button size="sm" tabIndex={-1} icon="print" onClick={() => void saveTalkFile(info, "handout")}>
          Handout
        </Button>
        <Button size="sm" tabIndex={-1} icon="download" onClick={() => void saveTalkFile(info, "pdf")}>
          PDF
        </Button>
        {talk.handIn && (
          <Button size="sm" tabIndex={-1} icon="send" onClick={() => void handInFile(info, talk.handIn!.file)}>
            Hand in
          </Button>
        )}
        <IconButton
          size="sm"
          tabIndex={-1}
          icon="more"
          label={`More for ${info.title}`}
          aria-haspopup="menu"
          onClick={(event) => {
            const at = event.currentTarget.getBoundingClientRect();
            onMenu({ x: at.left, y: at.bottom + 4 });
          }}
        />
      </div>
    </div>
  );
});
