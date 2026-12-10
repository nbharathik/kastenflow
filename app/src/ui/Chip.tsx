// A small label: a filter, a tag, a choice. Selected is the grey chosen
// colour with ink, never the accent. With `onRemove` it grows a button.

import "./kit.css";

import type { ReactNode } from "react";

import { Icon } from "./Icon";

interface ChipProps {
  children: ReactNode;
  selected?: boolean;
  /** Makes the chip a toggle button. */
  onClick?: () => void;
  /** Adds a remove button named "Remove <text>". */
  onRemove?: () => void;
  /** The chip's name for the remove button, when the children are not text. */
  label?: string;
}

export function Chip({ children, selected, onClick, onRemove, label }: ChipProps) {
  const name = label ?? (typeof children === "string" ? children : "chip");
  const body = onClick ? (
    <button type="button" className="ui-chip" aria-pressed={selected ?? false} onClick={onClick}>
      {children}
    </button>
  ) : (
    <span className={`ui-chip${selected ? " is-selected" : ""}`}>{children}</span>
  );
  if (!onRemove) return body;
  return (
    <span className={`ui-chip${selected ? " is-selected" : ""}`}>
      {children}
      <button type="button" className="ui-chip-x" aria-label={`Remove ${name}`} onClick={onRemove}>
        <Icon name="close" className="size-3" />
      </button>
    </span>
  );
}
