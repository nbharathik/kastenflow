// A property's value as quiet text, for the lines and cards that show a page's
// properties beside its title: lists, galleries and boards. An option is a
// small dot of its colour and its name, a relation the titles it names, a date
// as every view writes it, a ticked box its property's name.

import "./list/value-text.css";

import { memo } from "react";
import { useShallow } from "zustand/shallow";

import { readableDate, stampDay } from "../../../lib/dates";
import type { NoteMeta } from "../../../lib/vault/types";
import { relatedNote } from "../../panel/links/related";
import { optionSwatch } from "../../panel/properties/schemas";
import { asList, asText, isChecked } from "../../panel/properties/values";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { CALCULATED, CalculatedCue, ProblemChip } from "../formula/FormulaMark";
import { formulaText } from "../formula/rows";
import { useCellProblem } from "../formula/use-formula-rows";
import { valueOf } from "../model";
import type { ShownDef } from "./shown";
import { urlLabel } from "./table/format";

/** The fields every note has that hold a moment: the day says enough. */
const STAMPS = new Set(["created", "updated", "modified"]);

const titlesOf = (notes: readonly NoteMeta[], value: unknown): string[] =>
  asList(value).map((item) => {
    const found = relatedNote(notes, item);
    return found ? titleOf(found) : item;
  });

function textOf(value: unknown, { key, label, def }: ShownDef): string {
  if (def === null) return STAMPS.has(key) ? stampDay(value) : asList(value).join(", ");
  switch (def.type) {
    case "formula":
      return formulaText(value);
    case "checkbox":
      return isChecked(value) ? `✓ ${label}` : "";
    case "date":
      return readableDate(value);
    case "url":
      return urlLabel(asText(value));
    default:
      return Array.isArray(value) ? asList(value).join(", ") : asText(value);
  }
}

/** A note's value as one line of text; "" when there is none. */
export function valueText(note: NoteMeta, shown: ShownDef): string {
  const value = valueOf(note, shown.key);
  return shown.def?.type === "relation" ? titlesOf(useWorkspace.getState().notes, value).join(", ") : textOf(value, shown);
}

/** Whether `ValueText` draws anything: a value, or for a formula perhaps the reason it has none. */
export const hasValue = (note: NoteMeta, shown: ShownDef): boolean => shown.def?.type === "formula" || valueText(note, shown) !== "";

interface ValueProps {
  note: NoteMeta;
  def: ShownDef;
}

function Options({ note, def: { key, label, def } }: ValueProps) {
  const chosen = asList(valueOf(note, key));
  if (chosen.length === 0) return null;
  return (
    <span className="kasten-value" title={`${label}: ${chosen.join(", ")}`}>
      {chosen.map((option, i) => (
        <span key={`${i} ${option}`} className="kasten-value-option">
          <span aria-hidden="true" className="kasten-value-dot" style={{ background: optionSwatch(option, def?.options ?? []).fg }} />
          {option}
        </span>
      ))}
    </span>
  );
}

function Relation({ note, def: { key, label } }: ValueProps) {
  const value = valueOf(note, key);
  // Drawn again only when a title it shows changes.
  const text = useWorkspace(useShallow((s) => titlesOf(s.notes, value))).join(", ");
  return text ? <span className="kasten-value" title={`${label}: ${text}`}>{text}</span> : null;
}

function Formula({ note, def: { key, label } }: ValueProps) {
  const why = useCellProblem(note.path, key);
  const text = formulaText(valueOf(note, key));
  if (why) return <ProblemChip sentence={why} />;
  if (!text) return null;
  return (
    <span className="kasten-value" title={`${label}: ${CALCULATED}`}>
      <CalculatedCue />
      {text}
    </span>
  );
}

/** The same, drawn. Nothing when there is no value. */
export const ValueText = memo(function ValueText({ note, def }: ValueProps) {
  switch (def.def?.type) {
    case "select":
    case "multi_select":
      return <Options note={note} def={def} />;
    case "relation":
      return <Relation note={note} def={def} />;
    case "formula":
      return <Formula note={note} def={def} />;
  }
  const text = valueText(note, def);
  return text ? <span className="kasten-value" title={text.includes(def.label) ? undefined : `${def.label}: ${text}`}>{text}</span> : null;
});
