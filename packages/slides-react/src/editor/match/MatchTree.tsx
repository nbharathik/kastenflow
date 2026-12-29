import type { Deck, Slide } from "@kasten-slides/wasm";
import { type JSX, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";

import type { ImageUrl } from "../../render/index.ts";
import { slideTitle } from "../dialogs/slide-title.ts";
import { thumbHeight } from "../filmstrip/model.ts";
import { SlideThumb } from "../filmstrip/SlideThumb.tsx";
import { findElement } from "../session/scope.ts";
import { Icon } from "../ui/Icon.tsx";
import { type Place, type Row, type Ticks, bySlide, placesOf, tickOf, whereOf } from "./rows.ts";

const THUMB = 96;

interface TreeProps {
  title: string;
  rows: readonly Row[];
  ticks: Ticks;
  /** The deck to draw thumbnails with. */
  deck: Deck;
  imageUrl: ImageUrl;
  onTick(places: readonly Place[]): void;
  onShow(places: readonly Place[]): void;
}

/** A thumbnail drawn once it is scrolled near, so that opening a value found on every slide draws the few in view. */
function LazyThumb({ deck, slide, number, imageUrl }: { deck: Deck; slide: Slide; number: number; imageUrl: ImageUrl }): JSX.Element {
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const node = box.current;
    if (near || !node) return;
    const watch = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setNear(true), { rootMargin: "200px" });
    watch.observe(node);
    return () => watch.disconnect();
  }, [near]);
  return (
    <span ref={box} className="ks-match-thumb" aria-hidden="true" style={{ width: THUMB, height: thumbHeight(deck.size, THUMB) }}>
      {near ? <SlideThumb deck={deck} slide={slide} number={number} count={deck.slides.length} width={THUMB} imageUrl={imageUrl} /> : null}
    </span>
  );
}

/** The value itself: a family in its own letters, a size, a colour with its sample. */
function Value({ row, side }: { row: Row; side: "from" | "to" }): JSX.Element {
  const value = row[side];
  if (row.kind === "color") {
    return (
      <span className="ks-match-value">
        <span className="ks-match-swatch" style={{ background: side === "from" ? row.from : row.hex }} />
        {value}
      </span>
    );
  }
  // The same to the eye, but written by hand: it becomes the theme's, and follows it from then on.
  const own = side === "to" && row.from.toLowerCase() === row.to.toLowerCase();
  if (row.kind === "size") return <span className="ks-match-value">{own ? "Theme size" : `${value} pt`}</span>;
  return (
    <span className="ks-match-value" style={{ fontFamily: `"${value.replace(/["\\]/g, "")}", var(--ks-font)` }}>
      {own ? "Theme font" : value}
    </span>
  );
}

function nameOf(slide: Slide | undefined, place: Place): string {
  const element = place.find.element === null ? undefined : slide && findElement(slide.elements, place.find.element);
  if (!element) return "Background";
  const text = element.type === "text" || element.type === "shape" ? element.text : element.type === "connector" ? element.label : null;
  const words = text?.paragraphs
    .map((paragraph) => paragraph.runs.map((run) => run.t).join(""))
    .join(" ")
    .trim();
  return element.name || words || `${element.type.charAt(0).toUpperCase()}${element.type.slice(1).replace("-", " ")}`;
}

/** The slides of a row, and under a slide with several things of it each of them. */
function Places({ row, item, ...props }: TreeProps & { row: Row; item: ItemMaker }): ReactNode {
  const { deck, ticks, imageUrl, onTick, onShow } = props;
  const at = new Map(deck.slides.map((slide, i) => [slide.id, i]));
  const show = (places: readonly Place[], name: string) => (
    <button type="button" className="ks-btn ks-text-btn" tabIndex={-1} aria-label={`Show ${name}`} onClick={() => onShow(places)}>
      Show
    </button>
  );
  const locked = (places: readonly Place[]) => (places.every((place) => place.find.locked) ? <span className="ks-match-small">Locked</span> : null);
  return bySlide(row.places).map(({ slide: id, places }) => {
    const index = at.get(id) ?? -1;
    const slide = deck.slides[index];
    if (!slide) return null;
    const name = `Slide ${index + 1}`;
    const key = `${row.key} ${id}`;
    return [
      item({
        key,
        level: 2,
        ticked: tickOf(ticks, places),
        label: `${name}, ${slideTitle(slide)}, ${placesOf(places.length)}`,
        onTick: () => onTick(places),
        onEnter: () => onShow(places),
        children: (
          <>
            <LazyThumb deck={deck} slide={slide} number={index + 1} imageUrl={imageUrl} />
            <span className="ks-match-what">
              <span className="ks-match-line">{slideTitle(slide)}</span>
              <span className="ks-match-small">
                {name}, {placesOf(places.length)}
              </span>
              {locked(places)}
            </span>
            {show(places, name)}
          </>
        ),
      }),
      places.length > 1
        ? places.map((place) =>
            item({
              key: place.key + row.to,
              level: 3,
              ticked: tickOf(ticks, [place]),
              label: `${nameOf(slide, place)}${place.find.locked ? ", locked" : ""}`,
              onTick: () => onTick([place]),
              onEnter: () => onShow([place]),
              children: (
                <>
                  <span className="ks-match-what">
                    <span className="ks-match-line">{nameOf(slide, place)}</span>
                    {locked([place])}
                  </span>
                  {show([place], nameOf(slide, place))}
                </>
              ),
            }),
          )
        : null,
    ];
  });
}

interface ItemProps {
  key: string;
  level: 1 | 2 | 3;
  ticked: boolean | "mixed";
  label: string;
  open?: boolean;
  onTick(): void;
  /** Enter: opens a row, shows a place. */
  onEnter(): void;
  children: ReactNode;
}
type ItemMaker = (props: ItemProps) => JSX.Element;

/** The values of one kind as a tree: one stop for Tab, arrows walk it, Space ticks, Enter opens a value or shows a place. */
export function MatchTree(props: TreeProps): JSX.Element {
  const { title, rows, ticks, onTick } = props;
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [stop, setStop] = useState<string | null>(null);
  const tree = useRef<HTMLDivElement>(null);
  const rowKeys = new Set(rows.flatMap((row) => [row.key, ...(open.has(row.key) ? row.places.flatMap((place) => [`${row.key} ${place.slide}`, place.key + row.to]) : [])]));
  const current = stop !== null && rowKeys.has(stop) ? stop : rows[0]?.key;

  const setRow = (key: string, on: boolean): void =>
    setOpen((was) => {
      const next = new Set(was);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  const walk = (event: KeyboardEvent, props: ItemProps): void => {
    // Keys pressed on a button of the item are the button's.
    if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return;
    const items = [...(tree.current?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])];
    const at = items.indexOf(event.currentTarget as HTMLElement);
    const levelOf = (node: HTMLElement | undefined): number => Number(node?.getAttribute("aria-level") ?? 0);
    const go = (node: HTMLElement | undefined): void => node?.focus();
    if (event.key === "ArrowDown") go(items[at + 1]);
    else if (event.key === "ArrowUp") go(items[at - 1]);
    else if (event.key === "Home") go(items[0]);
    else if (event.key === "End") go(items.at(-1));
    else if (event.key === "ArrowRight") {
      if (props.open === false) props.onEnter();
      else if (levelOf(items[at + 1]) > props.level) go(items[at + 1]);
    } else if (event.key === "ArrowLeft") {
      if (props.open) props.onEnter();
      else go(items.slice(0, at).findLast((node) => levelOf(node) < props.level));
    } else if (event.key === " ") props.onTick();
    else if (event.key === "Enter") props.onEnter();
    else return;
    event.preventDefault();
  };

  const item: ItemMaker = (props) => (
    <div
      key={props.key}
      role="treeitem"
      className={`ks-match-item is-level-${props.level}`}
      aria-level={props.level}
      aria-checked={props.ticked}
      aria-expanded={props.open}
      aria-label={props.label}
      tabIndex={props.key === current ? 0 : -1}
      onFocus={(event) => event.target === event.currentTarget && setStop(props.key)}
      onKeyDown={(event) => walk(event, props)}
    >
      <input
        type="checkbox"
        tabIndex={-1}
        aria-hidden="true"
        checked={props.ticked === true}
        ref={(box) => {
          if (box) box.indeterminate = props.ticked === "mixed";
        }}
        onChange={props.onTick}
      />
      {props.children}
    </div>
  );

  return (
    <section className="ks-match-group">
      <h3 className="ks-match-title">{title}</h3>
      <div ref={tree} role="tree" aria-label={title} aria-multiselectable="true">
        {rows.map((row) => {
          const shown = open.has(row.key);
          const toggle = () => setRow(row.key, !shown);
          return [
            item({
              key: row.key,
              level: 1,
              ticked: tickOf(ticks, row.places),
              label: `${row.from}${row.kind === "size" ? " pt" : ""}, ${whereOf(row.places)}, becomes ${row.to}${row.kind === "size" ? " pt" : ""}`,
              open: shown,
              onTick: () => onTick(row.places),
              onEnter: toggle,
              children: (
                <button type="button" className="ks-btn ks-match-row" tabIndex={-1} aria-hidden="true" onClick={toggle}>
                  <span className="ks-match-what">
                    <span className="ks-match-change">
                      <Value row={row} side="from" />
                      <Icon name="arrow-right" size={14} />
                      <Value row={row} side="to" />
                    </span>
                    <span className="ks-match-small">{whereOf(row.places)}</span>
                  </span>
                  <Icon name={shown ? "chevron-up" : "chevron-down"} size={14} />
                </button>
              ),
            }),
            shown ? <Places key={`${row.key} places`} {...props} row={row} item={item} /> : null,
          ];
        })}
      </div>
    </section>
  );
}
