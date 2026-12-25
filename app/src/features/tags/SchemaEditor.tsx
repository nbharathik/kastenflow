// A tag's properties: add, rename, retype,
// reorder and remove them, and list a select's options. A new name or type
// follows into every note as one change with one Undo; when a value cannot be
// kept that is said first.

import { useRef, useState } from "react";

import { useFlip } from "../../lib/flip";
import type { PropDef, PropertyChange, TagSchema } from "../../lib/vault/types";
import { Modal } from "../../ui/Modal";
import { Words } from "../../ui/Words";
import { validKey } from "../panel/properties/values";
import { FormulaField } from "./formula/FormulaField";
import { useFormulaChecks } from "./formula/use-formula-checks";
import { joinOptions, splitOptions } from "./option-list";
import { applyChange, changeOf, lossesOf } from "./property-changes";
import { useWorkspace } from "../workspace/store";

const TYPES: { type: string; label: string }[] = [
  { type: "text", label: "Text" },
  { type: "number", label: "Number" },
  { type: "select", label: "Select" },
  { type: "multi_select", label: "Multi-select" },
  { type: "date", label: "Date" },
  { type: "checkbox", label: "Checkbox" },
  { type: "url", label: "Link" },
  { type: "relation", label: "Relation" },
  { type: "formula", label: "Formula" },
];

const hasOptions = (type: string) => type === "select" || type === "multi_select";

interface Draft {
  /** Its row, wherever it is moved. */
  id: number;
  /** The property as it was; null for a new one. */
  was: PropDef | null;
  key: string;
  type: string;
  /** Options as typed: separated by commas, one holding a comma in quotes. */
  options: string;
  /** A formula property's formula as typed. */
  formula: string;
}

let drafted = 0;
const draftOf = (def: PropDef): Draft => ({ id: ++drafted, was: def, key: def.key, type: def.type, options: joinOptions(def.options), formula: def.formula ?? "" });

/** What is wrong with the drafts, if anything. */
function problem(drafts: Draft[]): string | null {
  const keys = drafts.map((d) => d.key.trim());
  for (const key of keys) {
    if (!key) return "Every property needs a name.";
    if (!validKey(key)) return `“${key}” can hold letters, digits, - and _, starting with a letter.`;
  }
  const twice = keys.find((k, i) => keys.indexOf(k) !== i);
  return twice ? `Two properties are called “${twice}”.` : null;
}

const defOf = (d: Draft): PropDef => ({
  key: d.key.trim(),
  type: d.type,
  options: hasOptions(d.type) ? splitOptions(d.options) : [],
  ...(d.type === "formula" ? { formula: d.formula.trim() } : {}),
});

/** What the change cannot keep; null when it is refused, which is told. */
async function lossesIn(tag: string, change: PropertyChange): Promise<string[] | null> {
  const { client, toast } = useWorkspace.getState();
  try {
    return client ? lossesOf(await client.planTagProperties(tag, change)) : null;
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err), "failed");
    return null;
  }
}

/** Whether a change reaches further than the list of properties itself, which the person has just seen. */
const tells = (before: TagSchema, change: PropertyChange): boolean =>
  (change.renamed?.length ?? 0) > 0 ||
  (change.options?.length ?? 0) > 0 ||
  before.properties.some((was) => {
    const now = change.properties.find((p) => p.key === was.key);
    return !now || now.type !== was.type || was.options.some((o) => !now.options.includes(o));
  });

export function SchemaEditor({ tag, schema, onClose }: { tag: string; schema: TagSchema | null; onClose: () => void }) {
  const [drafts, setDrafts] = useState<Draft[]>(() => (schema?.properties ?? []).map(draftOf));
  const [saving, setSaving] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  useFlip(list, drafts.map((d) => d.id).join());
  const issues = useFormulaChecks(drafts);
  const wrong = problem(drafts) ?? (issues.some(Boolean) ? "Fix the formula marked above before saving." : null);
  const edit = (i: number, patch: Partial<Draft>) => setDrafts(drafts.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const move = (i: number, by: -1 | 1) => {
    const next = [...drafts];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    setDrafts(next);
  };
  // What a change cannot keep, asked before it is made; null while there is nothing to ask.
  const [losses, setLosses] = useState<string[] | null>(null);
  const save = async (sure: boolean) => {
    if (wrong || saving) return;
    setSaving(true);
    try {
      const change = changeOf(drafts.map((d) => ({ was: d.was, now: defOf(d) })));
      const before = schema ?? { name: tag, color: null, properties: [], views: [], path: "" };
      const lost = sure ? [] : await lossesIn(tag, change);
      if (lost === null) return;
      if (lost.length > 0) return setLosses(lost);
      if (await applyChange(before, change, !tells(before, change))) onClose();
    } finally {
      setSaving(false);
    }
  };

  if (losses) {
    return (
      <Modal plain label={`Properties of #${tag}`} onClose={onClose} className="kasten-schema">
        <h2>Some values cannot be kept</h2>
        <ul className="kasten-schema-losses">
          {losses.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p className="kasten-schema-note">Everything else is changed as you asked, and Undo takes all of it back.</p>
        <div className="kasten-schema-actions">
          <button type="button" autoFocus className="kasten-tagdb-button" onClick={() => setLosses(null)}>
            Back
          </button>
          <button type="button" className="kasten-tagdb-button is-primary" disabled={saving} onClick={() => void save(true)}>
            <Words room="Change it">{saving ? "Saving…" : "Change it"}</Words>
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal plain label={`Properties of #${tag}`} onClose={onClose} className="kasten-schema">
      <h2>Properties of #{tag}</h2>
      <p className="kasten-schema-note">Notes tagged #{tag} show these in their Properties panel. A new name follows into every note.</p>
      <ol ref={list} className="kasten-schema-list">
        {drafts.map((d, i) => (
          <li key={d.id} data-flip={d.id}>
            <input aria-label="Property name" placeholder="name" value={d.key} onChange={(e) => edit(i, { key: e.target.value })} autoFocus={i === drafts.length - 1 && !d.key} />
            <select aria-label={`Type of ${d.key || "the new property"}`} value={d.type} onChange={(e) => edit(i, { type: e.target.value })}>
              {TYPES.map((t) => (
                <option key={t.type} value={t.type}>
                  {t.label}
                </option>
              ))}
            </select>
            {hasOptions(d.type) ? (
              <input aria-label={`Options of ${d.key || "the new property"}`} placeholder="Options, separated by commas" title={'Separate options with commas; put one holding a comma in "double quotes"'} value={d.options} onChange={(e) => edit(i, { options: e.target.value })} />
            ) : (
              <span />
            )}
            <span className="kasten-schema-tools">
              <button type="button" aria-label={`Move ${d.key || "property"} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button type="button" aria-label={`Move ${d.key || "property"} down`} disabled={i === drafts.length - 1} onClick={() => move(i, 1)}>
                ↓
              </button>
              <button type="button" aria-label={`Remove ${d.key || "property"}`} onClick={() => setDrafts(drafts.filter((_, j) => j !== i))}>
                ×
              </button>
            </span>
            {d.type === "formula" && <FormulaField name={d.key} value={d.formula} issue={issues[i] ?? null} onChange={(formula) => edit(i, { formula })} />}
          </li>
        ))}
      </ol>
      <button type="button" className="kasten-tagdb-add" onClick={() => setDrafts([...drafts, { id: ++drafted, was: null, key: "", type: "text", options: "", formula: "" }])}>
        + Add a property
      </button>
      {wrong && <p className="kasten-schema-problem">{wrong}</p>}
      <div className="kasten-schema-actions">
        <button type="button" className="kasten-tagdb-button" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="kasten-tagdb-button is-primary" disabled={Boolean(wrong) || saving} onClick={() => void save(false)}>
          <Words room="Saving…">{saving ? "Saving…" : "Save"}</Words>
        </button>
      </div>
    </Modal>
  );
}
