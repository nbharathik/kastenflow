// Changing a tag's properties so that nothing is lost: which new names are in
// a change, what the person should know before it is made, and the notice with
// its Undo afterwards. The core does the writing (`changeTagProperties`).

import type { PropDef, PropertyChange, PropertyEffect, PropertyReport, TagSchema } from "../../lib/vault/types";
import { schemaOf } from "../panel/properties/schemas";
import { useWorkspace } from "../workspace/store";
import type { UndoNotice } from "../workspace/notices";
import { remember, undoCommitted } from "../workspace/undo";
import { useTags } from "./store";
import { undoKept } from "./undo-kept";

const notes = (n: number) => `${n.toLocaleString()} ${n === 1 ? "note" : "notes"}`;

export const TYPE_NAMES: Readonly<Record<string, string>> = {
  text: "text",
  number: "a number",
  select: "a choice",
  multi_select: "several choices",
  date: "a day",
  checkbox: "a tick",
  url: "a link",
  relation: "a page",
  formula: "calculated",
};
/** Where a change reached; a tag without notes has nothing to count. */
const inNotes = (n: number) => (n === 0 ? "" : ` in ${notes(n)}`);
const typeName = (type: string) => TYPE_NAMES[type] ?? type;

/** A property as it was and as it shall be. */
export interface PropertyStep {
  was: PropDef | null;
  now: PropDef;
}

/** The option that only got another name: the lists are as long, and one place says something new. */
function renamedOption(was: readonly string[], now: readonly string[]): { from: string; to: string } | null {
  if (was.length !== now.length) return null;
  const places = was.flatMap((o, i) => (o === now[i] ? [] : [i]));
  if (places.length !== 1) return null;
  const [from, to] = [was[places[0]!]!, now[places[0]!]!];
  const other = (list: readonly string[], text: string) => list.some((o, i) => i !== places[0] && o.toLowerCase() === text.toLowerCase());
  return other(was, to) || other(now, from) ? null : { from, to };
}

/** The change that makes these properties, with what is only a new name told apart from what goes and what comes. */
export function changeOf(steps: readonly PropertyStep[]): PropertyChange {
  const renamed = steps.flatMap(({ was, now }) => (was && was.key !== now.key ? [{ from: was.key, to: now.key }] : []));
  const options = steps.flatMap(({ was, now }) => {
    const found = was ? renamedOption(was.options, now.options) : null;
    return found ? [{ key: now.key, ...found }] : [];
  });
  return { properties: steps.map((s) => s.now), renamed, options };
}

const shown = (value: unknown) => (Array.isArray(value) ? value.join(", ") : String(value));

/** What cannot be kept, a sentence each; empty when the change loses nothing. */
export function lossesOf(report: PropertyReport): string[] {
  return report.properties.flatMap((p) => {
    const out: string[] = [];
    if (p.unfit > 0) {
      const first = p.examples[0];
      const such = first ? `, such as “${shown(first.value)}” in ${first.title}` : "";
      out.push(
        p.typeWas !== null && report.schema.properties.find((d) => d.key === p.key)?.type === "formula"
          ? `${p.key} will be calculated. The values ${notes(p.unfit)} have for it stay in the notes and are no longer shown.`
          : `${p.key}: ${notes(p.unfit)} of ${p.notes.toLocaleString()} ${p.unfit === 1 ? "has" : "have"} a value that cannot be ${typeName(report.schema.properties.find((d) => d.key === p.key)?.type ?? "text")}${such}. It stays in the note as it is written.`,
      );
    }
    if (p.clashes.length > 0) out.push(`${notes(p.clashes.length)} ${p.clashes.length === 1 ? "has" : "have"} another value under “${p.key}” already. ${p.clashes.length === 1 ? "It keeps" : "They keep"} both, the old one still under “${p.was}”.`);
    return out;
  });
}

function effectWords(p: PropertyEffect, report: PropertyReport): string {
  const type = report.schema.properties.find((d) => d.key === p.key)?.type ?? "text";
  if (p.removed) return p.notes === 0 ? `Removed “${p.key}”` : `Removed “${p.key}”. ${p.notes === 1 ? "The note that has a value for it keeps it" : `The ${notes(p.notes)} that have a value for it keep it`}`;
  if (p.was !== null) return `Renamed “${p.was}” to “${p.key}”${inNotes(p.changed)}`;
  if (p.typeWas !== null) return `“${p.key}” is ${typeName(type)} now${p.notes === 0 ? "" : `, in ${notes(p.notes)}`}`;
  const gone = p.goneOptions[0];
  if (gone && p.goneOptions.length === 1) return gone.notes === 0 ? `Took “${gone.name}” off ${p.key}` : `Took “${gone.name}” off ${p.key}. ${gone.notes === 1 ? "The note that has it keeps it" : `The ${notes(gone.notes)} that have it keep it`}`;
  return `Changed “${p.key}”${inNotes(p.changed)}`;
}

/** What was done, for the notice. */
export function doneWords(tag: string, change: PropertyChange, report: PropertyReport): string {
  const option = change.options?.length === 1 ? change.options[0]! : null;
  const told = report.properties.filter((p) => p.removed || p.was !== null || p.typeWas !== null || p.goneOptions.length > 0);
  if (option && told.length === 0) {
    const effect = report.properties.find((p) => p.key === option.key);
    return `Renamed “${option.from}” to “${option.to}”${inNotes(effect?.changed ?? 0)}`;
  }
  if (told.length === 1 && !option) return effectWords(told[0]!, report);
  return report.notes > 0 ? `Changed the properties of #${tag} in ${notes(report.notes)}` : `Changed the properties of #${tag}`;
}

/** The same change the other way round, for a vault without history. A value written in another type may not come back as it was, so then there is none. */
function inverse(before: TagSchema, change: PropertyChange, report: PropertyReport): PropertyChange | null {
  if (report.properties.some((p) => (p.typeWas !== null && p.changed > 0) || p.clashes.length > 0)) return null;
  const was = new Map((change.renamed ?? []).map((r) => [r.to, r.from]));
  return {
    properties: before.properties,
    renamed: (change.renamed ?? []).map(({ from, to }) => ({ from: to, to: from })),
    options: (change.options ?? []).map(({ key, from, to }) => ({ key: was.get(key) ?? key, from: to, to: from })),
  };
}

function undoOf(tag: string, before: TagSchema, change: PropertyChange, report: PropertyReport): UndoNotice | undefined {
  const whole = undoCommitted(report.commit);
  if (whole) return whole;
  const back = inverse(before, change, report);
  if (!back) return undoKept(report.undo);
  const after = JSON.stringify(report.schema.properties);
  return {
    label: "Undo",
    run: async () => (await useTags.getState().changeProperties(tag, back)) !== null,
    fits: () => JSON.stringify(schemaOf(useTags.getState().schemas, tag)?.properties) === after,
  };
}

/** Makes the change and says so with an Undo; `quiet` only remembers it for Ctrl+Z. False when it was refused, which is told. */
export async function applyChange(before: TagSchema, change: PropertyChange, quiet = false): Promise<boolean> {
  const tag = before.name;
  const report = await useTags.getState().changeProperties(tag, change);
  if (!report) return false;
  const text = doneWords(tag, change, report);
  const undo = undoOf(tag, before, change, report);
  if (!quiet) useWorkspace.getState().toast(text, undo);
  else if (undo) remember(text, undo);
  return true;
}
