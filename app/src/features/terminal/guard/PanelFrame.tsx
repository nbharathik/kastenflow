// The column that shows what a session changed: its name, a way to close it,
// and Esc, which closes it from anywhere inside. The focus goes back to where it was.

import "./guard.css";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { IconButton } from "../../../ui/Button";
import { cornerChanged } from "../../chat/button-spot";
import { focusMovedOn, placeOf, returnTo } from "../../../ui/place";

export interface PanelProps {
  session: string;
  label: string;
  running: boolean;
  /** Opened by the person: the focus goes to it. */
  takeFocus?: boolean;
  /** Without the bar over it (in Settings): it has "Undo all" itself. */
  alone?: boolean;
  onClose(): void;
}

interface Props {
  title: string;
  takeFocus?: boolean;
  onClose(): void;
  actions?: ReactNode;
  foot?: ReactNode;
  children: ReactNode;
}

export function PanelFrame({ title, takeFocus = false, onClose, actions, foot, children }: Props) {
  const box = useRef<HTMLElement>(null);
  const [place] = useState(() => placeOf(document.activeElement));
  const [wanted] = useState(takeFocus);
  useEffect(() => {
    const mine = box.current;
    if (wanted && mine && !mine.contains(document.activeElement)) (mine.querySelector<HTMLElement>("[data-list-keys]") ?? mine).focus({ preventScroll: true });
    return () => {
      // Hidden with its tab, or drawn twice in a development build: it is still here.
      if (mine?.isConnected) return;
      if (wanted && !focusMovedOn(mine)) returnTo(place);
    };
  }, [wanted, place]);
  const hasFoot = Boolean(foot);
  useEffect(() => {
    cornerChanged();
    return cornerChanged;
  }, [hasFoot]);
  return (
    <section
      ref={box}
      tabIndex={-1}
      aria-label={title}
      className="kg-panel"
      onKeyDown={(event) => {
        // A dialog asked from here is drawn elsewhere and has an Esc of its own.
        if (event.key !== "Escape" || event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <header className="kg-panel-head">
        <h2>{title}</h2>
        {actions}
        <IconButton icon="close" size="sm" label="Close" onClick={onClose} />
      </header>
      <div className="kg-panel-body">{children}</div>
      {foot && <footer className="kg-panel-foot" data-corner-bar="">{foot}</footer>}
    </section>
  );
}
