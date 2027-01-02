import { type JSX, type ReactNode, useId } from "react";

export interface Tile<T extends string> {
  id: T;
  label: string;
  picture: ReactNode;
  disabled?: boolean;
}

interface Props<T extends string> {
  /** What is chosen: "Kind of chart". */
  label: string;
  /** The one that is chosen; null when none of them is what is being made. */
  value: T | null;
  tiles: readonly Tile<T>[];
  onPick(id: T): void;
  /** The names stand under the pictures (the default), or are only read out, for pictures that say it themselves. */
  named?: boolean;
  /** The window opens with the focus on the chosen one. */
  first?: boolean;
}

/** Choices as pictures in a row. They are one stop for Tab, and the arrow keys go through them. */
export function Tiles<T extends string>({ label, value, tiles, onPick, named = true, first = false }: Props<T>): JSX.Element {
  const name = useId();
  const focused = first ? (tiles.find((tile) => tile.id === value) ?? tiles[0]) : undefined;
  return (
    <div className={`ks-mk-tiles${named ? "" : " is-bare"}`} role="radiogroup" aria-label={label}>
      {tiles.map((tile) => (
        <label key={tile.id} className="ks-mk-tile">
          <input type="radio" name={name} checked={tile.id === value} disabled={tile.disabled} {...(named ? {} : { "aria-label": tile.label })} {...(tile === focused ? { "data-autofocus": "" } : {})} onChange={() => onPick(tile.id)} />
          <span className="ks-mk-picture" aria-hidden="true">
            {tile.picture}
          </span>
          {named ? <span className="ks-mk-name">{tile.label}</span> : null}
        </label>
      ))}
    </div>
  );
}
