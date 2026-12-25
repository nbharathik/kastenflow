// Home's "Go on with": what was really worked on last, each card at the place
// it was left. A page shows the line that was written last and what it says
// comes next; a deck its slide, a whiteboard its picture. One row of them;
// the rest are a press away. "Not now" puts one away until it is worked on
// again, a pin keeps one in front.

import "./go-on.css";

import { memo, useMemo } from "react";

import { useCalmOrder } from "../../../lib/calm-order";
import { relativeTime } from "../../../lib/dates";
import { lazyNow } from "../../../lib/lazy-now";
import { useElementSize } from "../../../lib/use-element-size";
import type { MenuItem } from "../../../shell/Menu";
import { openMenuHandlers } from "../../../shell/open-menu";
import { IconButton } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { usePlaceState } from "../../workspace/place-state";
import { howFrom, useWorkspace } from "../../workspace/store";
import { setAside, setWorkPinned } from "../../workspace/worked";
import { CardBoundary } from "../CardBoundary";
import { Section, SectionAction } from "../Section";
import type { GoOnCard } from "./model";
import { OpenAgain } from "./OpenAgain";
import { goOn, useGoOn, useLastLine, useNextLine } from "./use-go-on";

/** Apart from the rest: a slide's picture brings the Slides package with it. */
const Picture = lazyNow(() => import("./Picture").then((m) => m.Picture));

/** The narrowest a card may be, and the space between two. */
const CARD = 208;
const GAP = 12;
/** Side by side at most. */
const ACROSS = 3;

const idOf = (card: GoOnCard) => card.path;

/** Puts a card away; Ctrl+Z, or Undo in the notice, brings it back. */
export function notNow(card: Pick<GoOnCard, "path" | "title">): void {
  const put = (aside: boolean) => () => {
    setAside(card.path, aside);
    return true;
  };
  put(true)();
  useWorkspace.getState().toast(`“${card.title}” is back here once you work on it again`, { label: "Undo", run: put(false), again: put(true) });
}

export function GoOn() {
  const cards = useGoOn();
  // Drawn once there is a card: its width is measured as it comes.
  return cards.length > 0 ? <Cards cards={cards} /> : null;
}

function Cards({ cards }: { cards: readonly GoOnCard[] }) {
  const { rows, section } = useCalmOrder(cards, idOf);
  const [box, { w }] = useElementSize<HTMLDivElement>();
  const [all, setAll] = usePlaceState("go on all", false);
  const across = w === 0 ? ACROSS : Math.max(1, Math.min(ACROSS, Math.floor((w + GAP) / (CARD + GAP))));
  // Where they stand one under the other there is room for a few all the same.
  const first = across === 1 ? 2 : across;
  const shown = all ? rows : rows.slice(0, first);
  return (
    <Section name="Go on with" section={section} action={rows.length > first && <SectionAction onClick={() => setAll((on) => !on)}>{all ? "Show fewer" : `${rows.length - first} more`}</SectionAction>}>
      <div ref={box} className="kasten-goon" data-rove-across="" style={{ gridTemplateColumns: `repeat(${across}, minmax(0, 1fr))` }}>
        {shown.map((card) => (
          <Card key={card.path} card={card} />
        ))}
      </div>
      <OpenAgain />
    </Section>
  );
}

const Card = memo(function Card({ card }: { card: GoOnCard }) {
  const { path, title, kind, pinned } = card;
  const menu = (): MenuItem[] => [
    { label: pinned ? "Unpin from “Go on with”" : "Keep in front here", icon: <Icon name={pinned ? "pin-off" : "pin"} className="size-4" />, hint: "P", onSelect: () => setWorkPinned(path, !pinned) },
    { label: "Not now", icon: <Icon name="close" className="size-4" />, hint: "Del", onSelect: () => notNow(card) },
  ];
  const facts = [card.where, card.at === null ? null : relativeTime(card.at)].filter(Boolean).join(" · ");
  return (
    <div className="kasten-goon-card" data-flip={path}>
      <button
        type="button"
        data-rove=""
        className="kasten-goon-open"
        aria-label={[title, facts].filter(Boolean).join(", ")}
        onClick={(event) => goOn(card, howFrom(event))}
        onKeyDown={(event) => {
          if (event.ctrlKey || event.metaKey || event.altKey) return;
          if (event.key === "Delete" || event.key === "Backspace") notNow(card);
          else if (event.key === "p" || event.key === "P") setWorkPinned(path, !pinned);
          else return;
          event.preventDefault();
        }}
        {...openMenuHandlers(path, menu)}
      >
        <span className="kasten-goon-look" data-kind={kind} aria-hidden="true">
          {kind === "page" ? (
            <Words card={card} />
          ) : kind === "pdf" || kind === "diagram" ? (
            <Icon name={kind === "pdf" ? "book" : "diagram"} className="size-6 text-faint" />
          ) : (
            <CardBoundary name={title}>
              <Picture card={card} />
            </CardBoundary>
          )}
        </span>
        <span className="kasten-goon-title">
          <IconOrEmoji icon={card.icon} />
          <span>{title}</span>
          {pinned && <Icon name="pin" className="size-3 text-faint" />}
        </span>
        <span className="kasten-goon-facts">{facts || "Opened lately"}</span>
      </button>
      <span className="kasten-goon-tools">
        <IconButton icon={pinned ? "pin-off" : "pin"} label={pinned ? `Unpin ${title}` : `Keep ${title} in front`} size="sm" onClick={() => setWorkPinned(path, !pinned)} />
        <IconButton icon="close" label={`Not now: ${title}`} title="Not now" size="sm" onClick={() => notNow(card)} />
      </span>
    </div>
  );
});

/** What a page looks like where it was left: its last line, and what it says comes next. */
function Words({ card }: { card: GoOnCard }) {
  const line = useLastLine(card);
  const next = useNextLine(card);
  const same = useMemo(() => next !== null && line !== null && line.includes(next), [line, next]);
  return (
    <>
      {line && !same && <span className="kasten-goon-line">{line}</span>}
      {next && (
        <span className="kasten-goon-next">
          <b>Next</b> {next}
        </span>
      )}
      {!line && !next && <span className="kasten-goon-line is-empty">Nothing written yet</span>}
    </>
  );
}
