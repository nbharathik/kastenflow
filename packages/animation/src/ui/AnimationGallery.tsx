// Animations to choose from, as tiles: the still, the name and the number of steps. The one that is pointed at, or reached with the keys,
// plays after a short moment in the place of its still. Only one ever lives, so a long list costs no more than a short one.

import "./gallery.css";

import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";

import { AnimationView } from "../AnimationView";
import { type AnimationFile, readAnimation } from "../file";
import type { AnimationTheme } from "../theme";

/** What a tile needs to be drawn and played. */
export interface TileFile {
  text: string;
  inputs?: Record<string, unknown>;
  /** Whether the program may start by itself; a strange one stays a picture here. */
  known: boolean;
}

export interface AnimationTile {
  id: string;
  title: string;
  /** Other words it can be found by. */
  about?: string | null;
  /** How many steps it has; nothing is said of one. */
  steps?: number;
  /** Opens the file; asked for once, when the tile first comes into sight. */
  read(): Promise<TileFile>;
}

export interface AnimationTiles {
  name: string;
  tiles: readonly AnimationTile[];
}

export interface AnimationGalleryProps {
  /** What the list is called for assistive technology. */
  label: string;
  groups: readonly AnimationTiles[];
  /** The colours the pictures are drawn in. */
  theme: AnimationTheme;
  /** A click, or Enter. */
  onPick(tile: AnimationTile): void;
  /** Up in the first row: back to the field above. */
  onLeave?(): void;
  /** Called before the first program runs here: a host that says where the frame comes from does it now. */
  ready?(): Promise<void>;
  disabled?: boolean;
}

/** How long a tile is pointed at before it plays: passing over it starts nothing. */
const WAIT = 350;

/** The tiles that hold all these words, in the groups that have any. */
export function findTiles(groups: readonly AnimationTiles[], query: string): AnimationTiles[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (group: string, { title, about }: AnimationTile): boolean => {
    const all = `${title} ${about ?? ""} ${group}`.toLowerCase();
    return words.every((word) => all.includes(word));
  };
  return groups.map((group) => ({ name: group.name, tiles: group.tiles.filter((tile) => fits(group.name, tile)) })).filter((group) => group.tiles.length > 0);
}

const keyOf = (group: number, tile: AnimationTile): string => `${group}/${tile.id}`;

/** The tile above or below, by where they stand: the rows of two groups need not have the same length. */
function beside(all: HTMLElement[], from: HTMLElement, down: boolean): HTMLElement | undefined {
  const at = from.getBoundingClientRect();
  const boxes = all.map((tile) => ({ tile, box: tile.getBoundingClientRect() })).filter(({ box }) => (down ? box.top >= at.bottom - 1 : box.bottom <= at.top + 1));
  if (boxes.length === 0) return undefined;
  const row = down ? Math.min(...boxes.map(({ box }) => box.top)) : Math.max(...boxes.map(({ box }) => box.top));
  return boxes.filter(({ box }) => Math.abs(box.top - row) < 2).sort((a, b) => Math.abs(a.box.left - at.left) - Math.abs(b.box.left - at.left))[0]?.tile;
}

export function AnimationGallery({ label, groups, theme, onPick, onLeave, ready, disabled }: AnimationGalleryProps) {
  const list = useRef<HTMLDivElement>(null);
  /** The tile that is played, and the one Tab comes to. */
  const [playing, setPlaying] = useState<string | null>(null);
  const [stop, setStop] = useState<string | null>(null);
  const wait = useRef(0);
  const latest = useRef(ready);
  latest.current = ready;
  useEffect(() => () => clearTimeout(wait.current), []);

  const keys = groups.flatMap((group, g) => group.tiles.map((tile) => keyOf(g, tile)));
  const first = stop !== null && keys.includes(stop) ? stop : keys[0];

  const point = (key: string | null) => {
    clearTimeout(wait.current);
    if (key === playing) return;
    setPlaying(null);
    if (key === null) return;
    const mine = window.setTimeout(() => {
      const play = () => wait.current === mine && setPlaying(key);
      // Without its frame the tile stays a picture.
      void Promise.resolve(latest.current?.()).then(play, () => {});
    }, WAIT);
    wait.current = mine;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const all = [...(list.current?.querySelectorAll<HTMLElement>("[data-tile]") ?? [])];
    const at = all.findIndex((tile) => tile === document.activeElement);
    const from = all[at];
    if (!from) return;
    let to: HTMLElement | undefined;
    if (event.key === "ArrowRight") to = all[at + 1];
    else if (event.key === "ArrowLeft") to = all[at - 1];
    else if (event.key === "ArrowDown") to = beside(all, from, true);
    else if (event.key === "ArrowUp") {
      to = beside(all, from, false);
      if (!to) onLeave?.();
    } else if (event.key === "Home") to = all[0];
    else if (event.key === "End") to = all[all.length - 1];
    else return;
    event.preventDefault();
    to?.focus();
    to?.scrollIntoView?.({ block: "nearest" });
  };

  return (
    <div ref={list} className="kag" role="listbox" aria-label={label} onKeyDown={onKeyDown} onPointerLeave={() => point(null)}>
      {groups.map((group, g) => (
        <div key={group.name} role="group" aria-label={group.name}>
          <div className="kag-name" aria-hidden="true">
            {group.name}
          </div>
          <div className="kag-tiles" role="presentation">
            {group.tiles.map((tile) => {
              const key = keyOf(g, tile);
              return (
                <button
                  key={key}
                  type="button"
                  role="option"
                  aria-selected={false}
                  aria-label={(tile.steps ?? 1) > 1 ? `${tile.title}, ${tile.steps} steps` : tile.title}
                  title={tile.title}
                  data-tile=""
                  className="kag-tile"
                  tabIndex={key === first ? 0 : -1}
                  aria-disabled={disabled || undefined}
                  onClick={() => !disabled && onPick(tile)}
                  onPointerEnter={(event) => event.pointerType !== "touch" && point(key)}
                  onFocus={(event) => {
                    setStop(key);
                    // A click gives the focus as well; only the keys ask to see it.
                    if (event.currentTarget.matches(":focus-visible")) point(key);
                  }}
                  onBlur={() => point(null)}
                >
                  <Still tile={tile} theme={theme} play={playing === key} />
                  <span className="kag-foot" aria-hidden="true">
                    <span className="kag-title">{tile.title}</span>
                    {(tile.steps ?? 1) > 1 && <span className="kag-steps">{tile.steps} steps</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The picture of a tile: read and drawn once it comes near, alive while `play`. */
function Still({ tile, theme, play }: { tile: AnimationTile; theme: AnimationTheme; play: boolean }) {
  const box = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  const [got, setGot] = useState<TileFile | "failed" | null>(null);
  useEffect(() => {
    if (near || !box.current) return;
    const sight = new IntersectionObserver(([entry]) => entry?.isIntersecting && setNear(true), { rootMargin: "200px" });
    sight.observe(box.current);
    return () => sight.disconnect();
  }, [near]);
  const { read, id } = tile;
  useEffect(() => {
    if (!near) return;
    let gone = false;
    read().then(
      (file) => !gone && setGot(file),
      () => !gone && setGot("failed"),
    );
    return () => {
      gone = true;
    };
    // A tile is known by its id: a list that is made again reads nothing again.
  }, [near, id]);
  const file = useMemo((): AnimationFile | null => {
    if (!got || got === "failed") return null;
    try {
      return readAnimation(got.text);
    } catch {
      return null;
    }
  }, [got]);
  return (
    <span ref={box} className="kag-still" style={{ background: theme.background }} aria-hidden="true" inert>
      {file && got && got !== "failed" ? (
        <AnimationView file={file} inputs={got.inputs} theme={theme} bare auto still={!play || !got.known} className="kag-view" />
      ) : got ? (
        <span className="kag-broken">No picture</span>
      ) : null}
    </span>
  );
}
