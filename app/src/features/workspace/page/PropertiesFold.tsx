// One quiet line at the top of a page. Folded: the first values in words,
// how many more there are, the tags, and the way to a project's home when
// that is folded too. Unfolded: "Properties", over the rows themselves.

import { useEffect, type RefObject } from "react";

import { daySpan, readableDate } from "../../../lib/dates";
import type { NoteMeta, PropDef } from "../../../lib/vault/types";
import { Icon } from "../../../ui/Icon";
import { RANGE_KEYS } from "../../calendar/ranges";
import { pressFoldHome, useFoldedHome } from "../../projects/home-fold";
import { optionSwatch } from "../../panel/properties/schemas";
import { asText, dayOf } from "../../panel/properties/values";
import { tagPlace } from "../../tags/place";
import { usePrefs } from "../prefs";
import { useWorkspace } from "../store";
import { foldKey, isFolded, propertyCount, setFoldChoice, VIEW_KEYS } from "./properties-fold";

/** Whether `note`'s properties are folded now. Adding a property unfolds them first. */
export function useFolded(note: NoteMeta, adding: boolean): boolean {
  const mode = usePrefs((s) => s.propsFold);
  const choice = usePrefs((s) => s.propsFolded[foldKey(note)]);
  const folded = isFolded(mode, choice, propertyCount(note));
  useEffect(() => {
    if (adding && folded) setFoldChoice(note, false);
  }, [adding, folded, note]);
  return folded && !adding;
}

/** Values in the line, and the longest one that stands there. */
const SHOWN = 2;
const LONGEST = 28;

interface Shown {
  key: string;
  text: string;
  /** How many properties it says: a first and a last day are one. */
  of: number;
}

/** The first short values of a page, in words: a status, a stretch of days, a person. */
export function firstValues(props: Readonly<Record<string, unknown>>): Shown[] {
  const said = new Set<string>();
  const words = Object.entries(props).flatMap(([key, value]): Shown[] => {
    if (said.has(key) || VIEW_KEYS.has(key) || value === null || typeof value === "boolean" || (typeof value === "object" && !Array.isArray(value))) return [];
    const day = dayOf(value);
    const last = RANGE_KEYS.find(([first]) => first === key.toLowerCase())?.[1];
    const lastKey = Object.keys(props).find((k) => k.toLowerCase() === last);
    const until = lastKey ? dayOf(props[lastKey]) : "";
    if (day && lastKey && until) {
      said.add(lastKey);
      return [{ key, text: daySpan(day, until), of: 2 }];
    }
    const text = day ? readableDate(value) : asText(value).replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").trim();
    return text && text.length <= LONGEST ? [{ key, text, of: 1 }] : [];
  });
  return words.slice(0, SHOWN);
}

/** The end of the line: how many properties it does not say after `shown`, or null when it says them all. */
export function restWords(note: Pick<NoteMeta, "props">, shown: readonly Shown[]): string | null {
  const count = propertyCount(note);
  if (count === 0) return "Properties";
  const left = count - shown.reduce((n, v) => n + v.of, 0);
  if (left === 0) return null;
  const empty = Object.entries(note.props).every(([key, value]) => VIEW_KEYS.has(key) || !asText(value).trim());
  return `${left}${shown.length > 0 ? " more" : empty ? " empty" : ""} ${left === 1 ? "property" : "properties"}`;
}

interface FoldBarProps {
  note: NoteMeta;
  /** What a tag says of a property: a choice wears its colour. */
  defs: readonly PropDef[];
  folded: boolean;
  /** There is nothing to fold: only the project home stands in the line. */
  none: boolean;
  /** The button that folds them, for a focus that was in the rows as they folded. */
  toggle: RefObject<HTMLButtonElement | null>;
}

export function FoldBar({ note, defs, folded, none, toggle }: FoldBarProps) {
  const home = useFoldedHome(note);
  const values = folded ? firstValues(note.props) : [];
  const rest = folded ? restWords(note, values) : "Properties";
  const label = folded ? "Unfold properties" : "Fold properties";
  return (
    <div className={`kasten-props-fold${folded ? " is-folded" : ""}`}>
      {!none && (
        <button ref={toggle} type="button" className="kasten-props-fold-toggle" aria-expanded={!folded} aria-label={label} aria-description={folded ? [...values.map((v) => v.text), ...(rest ? [rest] : [])].join(", ") : undefined} title={label} onClick={() => setFoldChoice(note, !folded)}>
          {values.map(({ key, text }) => (
            <span key={key} className="kasten-props-fold-value">
              <Dot def={defs.find((d) => d.key === key)} value={text} />
              {text}
            </span>
          ))}
          {rest && <span className="kasten-props-fold-rest">{rest}</span>}
          <Icon name="chevron" className="kasten-props-fold-chevron size-3.5" />
        </button>
      )}
      {folded &&
        note.tags.map((tag) => (
          <button key={tag} type="button" className="kasten-props-fold-tag" title={`Open #${tag}`} onClick={() => useWorkspace.getState().go(tagPlace(tag))}>
            #{tag}
          </button>
        ))}
      {home && (
        <button type="button" className="kasten-props-fold-toggle" aria-expanded="false" onClick={(event) => pressFoldHome(home, false, event.currentTarget)}>
          Project home
          <Icon name="chevron" className="kasten-props-fold-chevron size-3.5" />
        </button>
      )}
    </div>
  );
}

/** The colour of a choice, as its chip has it. */
function Dot({ def, value }: { def: PropDef | undefined; value: string }) {
  if (def?.type !== "select") return null;
  return <span className="kasten-props-fold-dot" style={{ background: optionSwatch(value, def.options ?? []).fg }} aria-hidden="true" />;
}
