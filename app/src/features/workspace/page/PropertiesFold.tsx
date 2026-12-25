// One quiet line at the top of a page. Folded: the first values in words,
// how many more there are, the tags, and the way to a project's home when
// that is folded too. Unfolded: "Properties", over the rows themselves.

import { useEffect } from "react";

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
import { foldKey, isFolded, propertyCount, setFoldChoice } from "./properties-fold";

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
    if (said.has(key) || value === null || typeof value === "boolean" || (typeof value === "object" && !Array.isArray(value))) return [];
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

interface FoldBarProps {
  note: NoteMeta;
  /** What a tag says of a property: a choice wears its colour. */
  defs: readonly PropDef[];
  folded: boolean;
  /** There is nothing to fold: only the project home stands in the line. */
  none: boolean;
}

export function FoldBar({ note, defs, folded, none }: FoldBarProps) {
  const count = propertyCount(note);
  const home = useFoldedHome(note);
  const values = folded ? firstValues(note.props) : [];
  const left = count - values.reduce((n, v) => n + v.of, 0);
  const rest = `${left}${values.length > 0 ? " more" : ""} ${left === 1 ? "property" : "properties"}`;
  const label = folded ? "Unfold properties" : "Fold properties";
  return (
    <div className={`kasten-props-fold${folded ? " is-folded" : ""}`}>
      {!none && (
        <button type="button" className="kasten-props-fold-toggle" aria-expanded={!folded} aria-label={label} aria-description={folded && values.length > 0 ? values.map((v) => v.text).join(", ") : undefined} title={label} onClick={() => setFoldChoice(note, !folded)}>
          {values.map(({ key, text }) => (
            <span key={key} className="kasten-props-fold-value">
              <Dot def={defs.find((d) => d.key === key)} value={text} />
              {text}
            </span>
          ))}
          <span>{!folded || count === 0 ? "Properties" : left > 0 ? rest : null}</span>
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
