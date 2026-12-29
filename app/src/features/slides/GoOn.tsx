import { useEffect, useMemo, useRef, useState } from "react";

import { relativeTime } from "../../lib/dates";
import { freeKey, inFocusedPane, modalOpen } from "../../lib/keys";
import type { DeckInfo } from "../../lib/vault/types";
import { PointMenu } from "../../shell/PointMenu";
import type { MenuEntry } from "../../shell/Menu";
import { Button } from "../../ui/Button";
import { RowList, useRowList } from "../../ui/RowList";
import { useRowState } from "../../ui/Row";
import { useListKeys } from "../../ui/useListKeys";
import { howFrom, useWorkspace } from "../workspace/store";
import type { Layout } from "../workspace/tabs";
import { presentDeckAt, rehearseDeck } from "./cards/deck-show";
import { DeckPicture } from "./cards/DeckPicture";
import { leafThrough } from "./cards/leaf";
import { LeafPlace } from "./cards/LeafPanel";
import { useShowKeys } from "./cards/show-keys";
import { decksLeft } from "./deck-ui";
import { continueDeck, deckTabs } from "./return-to-slides";
import { type Leave, leavingKey } from "./sections";
import "./go-on.css";

const WIDTH = 240;

/** The deck to go on with: the one open in a tab, the shown one first, or else the one visited last, however many pages came after it. */
export function deckToGoOnWith(decks: readonly DeckInfo[], layout: Layout, recent: readonly string[]): DeckInfo | null {
  const byPath = new Map(decks.map((deck) => [deck.path, deck]));
  for (const path of [...deckTabs(layout).map((tab) => tab.path), ...recent, ...decksLeft()]) {
    const deck = byPath.get(path);
    if (deck && !deck.problem) return deck;
  }
  return null;
}

interface Props {
  decks: readonly DeckInfo[];
  /** Whether the keys are on nothing else yet: Enter then goes on with the deck, without a step to it first. */
  idle(): boolean;
  menuOf(deck: DeckInfo): MenuEntry[];
  onFilter?(): void;
  onLeave(to: Leave): void;
}

/** The first thing on the page: the deck that was left, at its slide, one Enter away. */
export function GoOn({ decks, ...rest }: Props) {
  const layout = useWorkspace((s) => s.layout);
  const recent = useWorkspace((s) => s.recent);
  const deck = useMemo(() => deckToGoOnWith(decks, layout, recent), [decks, layout, recent]);
  if (!deck) return null;
  return <Last deck={deck} {...rest} />;
}

function Last({ deck, idle, menuOf, onFilter, onLeave }: Omit<Props, "decks"> & { deck: DeckInfo }) {
  const ids = useMemo(() => [deck.path], [deck.path]);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const keys = useListKeys({
    rows: ids,
    onOpen: (path, event) => continueDeck(path, howFrom(event)),
    onTick: ([path]) => leafThrough(path, keys),
    onMenu: (_path, at) => setMenu(at),
    ...(onFilter ? { onFilter } : {}),
    textOf: () => deck.title,
  });
  useShowKeys(keys);
  const byPath = useMemo(() => new Map([[deck.path, deck]]), [deck]);
  const free = useRef(idle);
  useEffect(() => {
    free.current = idle;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.repeat || event.target !== document.body || !freeKey(event) || modalOpen() || !inFocusedPane(keys.el) || !free.current()) return;
      event.preventDefault();
      continueDeck(deck.path, howFrom(event));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [keys, deck.path]);
  return (
    <section aria-label="Go on with" className="go-section" onKeyDownCapture={(event) => leavingKey(event, keys, ids, 1, onLeave)}>
      <h2 className="go-head">Go on with</h2>
      <RowList label="The deck you left" keys={keys} className="go-list">
        <Row deck={deck} />
      </RowList>
      <LeafPlace keys={keys} byPath={byPath} />
      {menu && <PointMenu x={menu.x} y={menu.y} label={`More for ${deck.title}`} items={menuOf(deck)} onClose={() => setMenu(null)} />}
    </section>
  );
}

function Row({ deck }: { deck: DeckInfo }) {
  const keys = useRowList()?.keys;
  const { current } = useRowState(deck.path);
  return (
    <div id={keys?.domId(deck.path)} role="row" data-row={deck.path} data-current={current ? "" : undefined} aria-rowindex={1} className="go-row">
      <span role="gridcell" className="go-slide">
        <DeckPicture info={deck} width={WIDTH} />
      </span>
      <div role="gridcell" className="go-says">
        <span className="go-title" title={deck.title}>
          {deck.title}
        </span>
        <span className="text-12 text-muted">{typeof deck.modified === "number" && `Edited ${relativeTime(deck.modified)}`}</span>
        <span className="go-buttons">
          <Button size="sm" tabIndex={-1} onClick={(event) => continueDeck(deck.path, howFrom(event))}>
            Go on
          </Button>
          <Button size="sm" tabIndex={-1} icon="present" onClick={() => void presentDeckAt(deck.path)}>
            Present
          </Button>
          <Button size="sm" tabIndex={-1} icon="clock" onClick={() => void rehearseDeck(deck.path)}>
            Rehearse
          </Button>
        </span>
      </div>
    </div>
  );
}
