// A page's two versions side by side: what they share is calm and folded where
// it is long, and each place where they differ is marked as the review's diffs
// are, with its own choice. In a narrow window the two stand one over the other.

import "../review/review.css";
import "./clashes.css";

import { memo, useMemo, useState } from "react";

import type { ClashSide, ClashView } from "../../lib/vault/sync-types";
import { fileUrl, IMAGE_FILE } from "../../lib/vault/file-url";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Segmented, type Choice } from "../../ui/Segmented";
import { changedSpan, diffLines, pairRows, type Cell } from "../review/diff";
import { Marked } from "../review/DiffView";
import { count } from "../review/words";
import { openKind } from "../workspace/open-kind";
import { chosenAt, foldSame, linesIn, type Choices, type Place } from "./choices";
import { isPagePath } from "../../lib/vault/note-name";

export const MINE = "This computer";
export const THEIRS = "The other computer";

const SIDES: readonly Choice<ClashSide>[] = [
  { value: "mine", label: "Keep mine" },
  { value: "theirs", label: "Keep theirs" },
  { value: "both", label: "Keep both" },
];

/** The three choices; none is pressed while it is open. */
export function SideChoice({ label, value, both = true, onChange }: { label: string; value: ClashSide | null; both?: boolean; onChange(side: ClashSide): void }) {
  return (
    <Segmented<ClashSide | "">
      radio
      label={label}
      value={value ?? ""}
      choices={both ? SIDES : SIDES.slice(0, 2)}
      onChange={(side) => {
        if (side) onChange(side);
      }}
    />
  );
}

interface PlacesProps {
  view: ClashView;
  places: readonly Place[];
  choices: Choices;
  /** The place the keys are on. */
  current: number;
  narrow: boolean;
  onCurrent(index: number): void;
  onChoose(index: number, side: ClashSide): void;
  /** Goes to look at one of two files. */
  onOpen(path: string): void;
}

export function Places({ view, places, choices, current, narrow, onCurrent, onChoose, onOpen }: PlacesProps) {
  const pieces = useMemo(() => foldSame(linesIn(view, places)), [view, places]);
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set());
  const lines = useMemo(() => linesIn(view, places), [view, places]);
  const draw = (place: Place) => {
    const index = places.indexOf(place);
    return <OnePlace key={place.key} place={place} index={index} of={places.length} chosen={chosenAt(choices, place)} current={index === current} narrow={narrow} onCurrent={onCurrent} onChoose={onChoose} />;
  };
  const heads = !narrow && (
    <div className="kasten-clash-heads" aria-hidden="true">
      <span>{MINE}</span>
      <span>{THEIRS}</span>
    </div>
  );

  if (view.kind === "file") {
    return (
      <>
        <div className={`kasten-clash-files${narrow ? " is-narrow" : ""}`}>
          <FileSide name={MINE} path={view.path} onOpen={onOpen} />
          <FileSide name={THEIRS} path={view.copy} onOpen={onOpen} />
        </div>
        {places.map(draw)}
      </>
    );
  }
  const fields = places.filter((place) => place.part?.kind === "field");
  return (
    <>
      {heads}
      {fields.length > 0 && <div className="kasten-clash-fields">{fields.map(draw)}</div>}
      {pieces.map((piece) => {
        if ("fold" in piece) {
          if (open.has(piece.start)) {
            return <Same key={piece.start} lines={lines.slice(piece.start, piece.start + piece.count).map((line) => ("same" in line ? line.same : ""))} narrow={narrow} />;
          }
          return (
            <button key={piece.start} type="button" className="kasten-clash-fold" aria-expanded={false} onClick={() => setOpen((was) => new Set(was).add(piece.start))}>
              <Icon name="more" className="size-3.5" />
              {count(piece.count, "line")} the same
            </button>
          );
        }
        return "place" in piece.item ? draw(piece.item.place) : <Same key={piece.index} lines={[piece.item.same]} narrow={narrow} />;
      })}
    </>
  );
}

/** Lines both versions have: on both sides to read each through, and once for a screen reader. */
const Same = memo(function Same({ lines, narrow }: { lines: readonly string[]; narrow: boolean }) {
  return (
    <table className="kr-diff" role="presentation">
      <tbody>
        {lines.map((line, i) => (
          <tr key={i}>
            <td>{line || "\u00a0"}</td>
            {!narrow && <td aria-hidden="true">{line || "\u00a0"}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
});

interface OneProps {
  place: Place;
  index: number;
  of: number;
  chosen: ClashSide | null;
  current: boolean;
  narrow: boolean;
  onCurrent(index: number): void;
  onChoose(index: number, side: ClashSide): void;
}

function OnePlace({ place, index, of, chosen, current, narrow, onCurrent, onChoose }: OneProps) {
  const { part } = place;
  const name = part?.kind === "field" ? part.name : part ? `Place ${index + 1} of ${of}` : "Which file to keep";
  return (
    <section
      role="group"
      tabIndex={-1}
      data-place={index}
      data-current={current ? "" : undefined}
      data-chosen={chosen ?? undefined}
      aria-label={`${name}${chosen ? "" : ", not chosen yet"}`}
      className="kasten-clash-place"
      onFocus={() => onCurrent(index)}
      onMouseDown={() => onCurrent(index)}
    >
      <div className="kasten-clash-place-head">
        <span className="kasten-clash-name" title={name}>
          {name}
        </span>
        {!chosen && <span className="kasten-clash-open">Not chosen yet</span>}
        <SideChoice label={`Keep for ${name}`} value={chosen} both={place.both} onChange={(side) => onChoose(index, side)} />
      </div>
      {part && <Differing mine={part.mine} theirs={part.theirs} narrow={narrow} label={name} />}
    </section>
  );
}

function Differing({ mine, theirs, narrow, label }: { mine: string; theirs: string; narrow: boolean; label: string }) {
  const rows = useMemo(() => pairRows(diffLines(mine, theirs)), [mine, theirs]);
  const spans = rows.map(({ left, right }) => (left?.kind === "del" && right?.kind === "add" ? changedSpan(left.text, right.text) : null));
  const side = (which: "left" | "right", i: number) => {
    const cell = rows[i]![which];
    const none = i === 0 && (which === "left" ? mine : theirs) === "" ? (which === "left" ? "Not on this computer" : "Not on the other computer") : "";
    return <Side side={which} cell={cell} none={none} start={spans[i]?.start} end={which === "left" ? spans[i]?.endA : spans[i]?.endB} />;
  };
  if (narrow) {
    return (["left", "right"] as const).map((which) => (
      <table key={which} className="kr-diff">
        <caption>{which === "left" ? MINE : THEIRS}</caption>
        <tbody>{rows.map((row, i) => (row[which] || (i === 0 && !rows.some((r) => r[which]))) && <tr key={i}>{side(which, i)}</tr>)}</tbody>
      </table>
    ));
  }
  return (
    <table className="kr-diff" aria-label={`${label}, both versions`}>
      <thead className="sr-only">
        <tr>
          <th scope="col">{MINE}</th>
          <th scope="col">{THEIRS}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((_, i) => (
          <tr key={i}>
            {side("left", i)}
            {side("right", i)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Side({ side, cell, none, start, end }: { side: "left" | "right"; cell: Cell | null; none: string; start?: number; end?: number }) {
  if (!cell) return <td className="kasten-clash-none">{none}</td>;
  return (
    <td data-side={side} className={cell.kind === "same" ? undefined : `kr-${cell.kind}`}>
      {cell.text ? <Marked text={cell.text} start={start} end={end} /> : "\u00a0"}
    </td>
  );
}

/** One of two files that are kept whole: the picture itself, or a way to go and look. */
function FileSide({ name, path, onOpen }: { name: string; path: string; onOpen(path: string): void }) {
  const picture = IMAGE_FILE.test(path) ? fileUrl(path) : null;
  // Only what has a view of its own can be opened: anything else would open as a page.
  const opens = isPagePath(path) || openKind(path) !== "page";
  return (
    <div className="kasten-clash-file">
      <h3>{name}</h3>
      {picture && <img src={picture} alt={`The picture on ${name.toLowerCase()}`} />}
      <p title={path}>{path.slice(path.lastIndexOf("/") + 1)}</p>
      {opens && (
        <Button size="sm" aria-label={`Open the version of ${name.toLowerCase()}`} onClick={() => onOpen(path)}>
          Open
        </Button>
      )}
    </div>
  );
}
