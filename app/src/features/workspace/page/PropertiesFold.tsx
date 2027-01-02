// What the line of a page's properties says while they are folded: the first
// values in words, and how many more there are.

import { useEffect } from "react";

import { daySpan, readableDate } from "../../../lib/dates";
import type { NoteMeta, PropDef } from "../../../lib/vault/types";
import { RANGE_KEYS } from "../../calendar/ranges";
import { optionSwatch } from "../../panel/properties/schemas";
import { asText, dayOf } from "../../panel/properties/values";
import { usePrefs } from "../prefs";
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
  if (Object.entries(note.props).every(([key, value]) => VIEW_KEYS.has(key) || !asText(value).trim())) return "Empty";
  const left = propertyCount(note) - shown.reduce((n, v) => n + v.of, 0);
  return left === 0 ? null : `${left}${shown.length > 0 ? " more" : ""}`;
}

/** The whole line in words, for who hears it. */
export function foldedWords(note: Pick<NoteMeta, "props">): string {
  const values = firstValues(note.props);
  return [...values.map((v) => v.text), restWords(note, values)].filter(Boolean).join(", ");
}

/** The first values and how many more; `defs` is what the page's tags say of its properties: a choice wears its colour. */
export function FirstValues({ note, defs }: { note: NoteMeta; defs: readonly PropDef[] }) {
  const values = firstValues(note.props);
  const rest = restWords(note, values);
  return (
    <>
      {values.map(({ key, text }) => (
        <span key={key} className="kasten-props-value">
          <Dot def={defs.find((d) => d.key === key)} value={text} />
          <span>{text}</span>
        </span>
      ))}
      {rest && <span className="kasten-props-rest">{rest}</span>}
    </>
  );
}

/** The colour of a choice, as its chip has it. */
function Dot({ def, value }: { def: PropDef | undefined; value: string }) {
  if (def?.type !== "select") return null;
  return <span className="kasten-props-dot" style={{ background: optionSwatch(value, def.options ?? []).fg }} aria-hidden="true" />;
}
