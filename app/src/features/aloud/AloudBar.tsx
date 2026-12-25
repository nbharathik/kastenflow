// The bar while something is read aloud: a sentence back, pause, a sentence
// on, the speed, stop. It never takes the focus or the caret, and says
// nothing to a screen reader by itself: that would talk over the voice.

import { useEffect, useLayoutEffect, useState, type MouseEvent } from "react";

import { IconButton } from "../../ui/Button";
import { openLayer } from "../../ui/layers";
import { usePrefs } from "../workspace/prefs";
import { setAloudRate, stepAloud, stopAloud, toggleAloud } from "./player";
import { rateLabel, RATES, useAloud } from "./state";
import "./aloud-bar.css";

/** The keys of the bar, while it is there; Shift goes back, as with F6. */
const KEYS: Record<string, () => void> = { F7: () => stepAloud(1), "Shift+F7": () => stepAloud(-1), F9: toggleAloud };

/** The next speed up, and after the fastest the slowest. */
export const nextRate = (rate: number): number => RATES.find((r) => r > rate) ?? RATES[0];

/** A press with the pointer leaves the focus, and so the caret, where it is. */
const keepFocus = (event: MouseEvent) => event.preventDefault();

/** Over a deck the bar stands on the notes and not in them, so that they can be read along. */
function useOverNotes(deck: string): number | undefined {
  const [bottom, setBottom] = useState<number>();
  useLayoutEffect(() => {
    const measure = () => {
      const notes = deck ? document.querySelector(".ks-notes")?.getBoundingClientRect() : undefined;
      setBottom(notes && notes.height > 0 ? window.innerHeight - notes.top + 8 : undefined);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [deck]);
  return bottom;
}

export default function AloudBar() {
  const { status, at, count, label, deck } = useAloud();
  const bottom = useOverNotes(deck);
  const rate = usePrefs((s) => s.aloudRate);
  const playing = status === "playing";

  useEffect(() => {
    const layer = openLayer();
    const press = (event: KeyboardEvent) => {
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      // Something opened since is closed first.
      const act = event.key === "Escape" && !event.shiftKey ? (layer.isTop() ? stopAloud : undefined) : KEYS[(event.shiftKey ? "Shift+" : "") + event.key];
      if (!act) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat || event.key !== "F9") act();
    };
    window.addEventListener("keydown", press, true);
    return () => {
      window.removeEventListener("keydown", press, true);
      layer.close();
    };
  }, []);

  return (
    <div className="kasten-aloud-bar" role="group" aria-label={`Reading aloud: ${label}`} data-corner-bar style={{ bottom }} onMouseDown={keepFocus}>
      <IconButton icon="chevron-left" label="Sentence back (Shift+F7)" aria-keyshortcuts="Shift+F7" onClick={() => stepAloud(-1)} />
      <IconButton icon={playing ? "pause" : "play"} label={playing ? "Pause (F9)" : "Go on reading (F9)"} aria-keyshortcuts="F9" onClick={toggleAloud} />
      <IconButton icon="chevron" label="Sentence on (F7)" aria-keyshortcuts="F7" onClick={() => stepAloud(1)} />
      <span className="kasten-aloud-count" title={label}>
        {at + 1} of {count}
      </span>
      <button type="button" className="ui-btn is-quiet kasten-aloud-rate" aria-label={`Speed ${rateLabel(rate)}, change to ${rateLabel(nextRate(rate))}`} title="Speed" onClick={() => setAloudRate(nextRate(rate))}>
        {rateLabel(rate)}
      </button>
      <IconButton icon="close" label="Stop reading (Esc)" aria-keyshortcuts="Escape" onClick={stopAloud} />
    </div>
  );
}
