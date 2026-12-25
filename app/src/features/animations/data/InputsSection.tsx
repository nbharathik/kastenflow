// The inputs of an animation in its panel: what the program asks for and does not have comes first, then each input with where it comes
// from and a small look at it. Words and numbers are changed in place; tables and pictures are chosen, and updated when somebody asks.

import "./inputs.css";

import type { AnimationFile, AnimationInput } from "@kasten-slides/animation/file";
import { useEffect, useId, useMemo, useState } from "react";

import { said } from "../../../lib/said";
import type { AnimationDoc } from "../../../lib/vault/animation-types";
import { fileUrl } from "../../../lib/vault/file-url";
import type { NoteMeta, VaultClient } from "../../../lib/vault/types";
import { Button, IconButton } from "../../../ui/Button";
import { onPageFiles } from "../../slides/events";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { type Asked, freshInputName, missingInputs } from "./asked";
import { changeInputs, inOrder, sayChanged } from "./change";
import { ChooseData, type Chosen, isNumber } from "./ChooseData";
import { readCsv } from "./csv";
import { refreshInputs, staleInputs } from "./refresh";
import { pageOf, sourceOf } from "./sources";

const KINDS: Record<AnimationInput["kind"], string> = { table: "Table", picture: "Picture", text: "Words", number: "Number" };
const ASKS: Record<AnimationInput["kind"], string> = { table: "a table", picture: "a picture", text: "words", number: "a number" };
const labelOf = (input: Pick<AnimationInput, "name" | "label">) => input.label?.trim() || input.name;
const listed = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** An input with other data: its name, its label and keys nobody knows stay, where the old data came from does not. */
export function withData(input: AnimationInput, chosen: Chosen["input"]): AnimationInput {
  const { value: _, asset: __, from: ___, ...rest } = input;
  return { ...rest, ...chosen };
}

/** The inputs whose source holds newer numbers, looked for as the panel opens and when a page changes; nothing is changed by it. */
function useStale(client: VaultClient | null, file: AnimationFile): string[] {
  const [stale, setStale] = useState<{ file: AnimationFile; names: string[] } | null>(null);
  useEffect(() => {
    if (!client || !(file.settings.inputs ?? []).some(sourceOf)) return;
    let gone = false;
    let waiting: ReturnType<typeof setTimeout> | undefined;
    const lookNow = () =>
      void staleInputs(client, file).then(
        (names) => !gone && setStale({ file, names }),
        // Not asked for by anybody: "Update" says why a source cannot be read.
        () => {},
      );
    lookNow();
    const stop = onPageFiles(() => {
      clearTimeout(waiting);
      waiting = setTimeout(lookNow, 500);
    });
    return () => {
      gone = true;
      clearTimeout(waiting);
      stop();
    };
  }, [client, file]);
  return stale?.file === file ? stale.names : [];
}

function sourceWords(input: AnimationInput, notes: readonly NoteMeta[]): string {
  const kind = KINDS[input.kind] ?? input.kind;
  if (input.asset) return `${kind}, ${input.asset.slice(input.asset.lastIndexOf("/") + 1)}`;
  const source = sourceOf(input);
  if (!source) return kind;
  if (source.kind === "tag") return `${kind}, #${source.tag}`;
  const page = pageOf(notes, source.page);
  if (!page) return `${kind}, its page is gone`;
  return `${kind}, ${titleOf(page)}${source.heading ? ` › ${source.heading}` : ""}`;
}

type Choosing = { input: AnimationInput } | { asked: Asked } | "new";

export function InputsSection({ doc, file, onChanged }: { doc: AnimationDoc; file: AnimationFile; onChanged(doc: AnimationDoc): void }) {
  const client = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const heading = useId();
  const [choosing, setChoosing] = useState<Choosing | null>(null);
  const [busy, setBusy] = useState(false);
  const inputs = useMemo(() => (Array.isArray(file.settings.inputs) ? file.settings.inputs : []), [file]);
  const asked = useMemo(() => missingInputs(file.code, inputs), [file, inputs]);
  const stale = useStale(client, file);
  if (!client) return null;

  const change = (edit: (now: AnimationInput[]) => AnimationInput[], words: string) => {
    setBusy(true);
    changeInputs(client, doc.path, edit)
      .then((changed) => sayChanged(client, changed, words, onChanged), said("Could not change the animation"))
      .finally(() => setBusy(false));
  };
  const give = (name: string, chosen: Pick<Chosen, "input"> & Partial<Chosen>) => {
    const known = inputs.find((input) => input.name === name);
    const words = `${known ? "Changed" : "Added"} ${known ? labelOf(known) : chosen.label || name}${chosen.cut ? `. ${chosen.cut}` : ""}`;
    change(
      (now) =>
        now.some((input) => input.name === name)
          ? now.map((input) => (input.name === name ? withData(input, chosen.input) : input))
          : [...now, { name, ...chosen.input, ...(chosen.label && { label: chosen.label }) }],
      words,
    );
  };
  const update = (only?: string[]) => {
    setBusy(true);
    inOrder(async () => ({ before: await client.animation(doc.path), ...(await refreshInputs(client, doc.path, only)) }))
      .then(({ before, doc: after, changed, missing, cut }) => {
        const labels = (names: string[]) => listed(names.map((name) => labelOf(inputs.find((input) => input.name === name) ?? { name })));
        const gone = missing.length > 0 ? `${labels(missing)} ${missing.length === 1 ? "has its source no longer and keeps" : "have their sources no longer and keep"} the old data` : "";
        if (changed.length > 0) sayChanged(client, { before, after }, [`Updated ${labels(changed)}`, ...cut.map((words) => words.replace(/\.$/, "")), gone].filter(Boolean).join(". "), onChanged);
        else useWorkspace.getState().toast(gone || "Nothing newer");
      }, said("Could not update the data"))
      .finally(() => setBusy(false));
  };
  const choose = (chosen: Chosen) => {
    const target = choosing;
    setChoosing(null);
    if (target === null) return;
    if (target === "new") {
      const taken = [...inputs, ...asked].map((input) => input.name);
      give(freshInputName(chosen.label, taken), chosen);
    } else give("input" in target ? target.input.name : target.asked.name, chosen);
  };

  const updatable = inputs.filter((input) => sourceOf(input) || input.asset);
  const newer = inputs.filter((input) => stale.includes(input.name));
  return (
    <section className="kasten-animation-inputs" aria-labelledby={heading} aria-busy={busy}>
      <div className="kasten-animation-inputs-head">
        <h3 id={heading}>Inputs</h3>
        {updatable.length > 1 && newer.length === 0 && (
          <Button size="sm" tone="quiet" disabled={busy} onClick={() => update()}>
            Update all
          </Button>
        )}
        <IconButton icon="plus" size="sm" label="Add data" disabled={busy} onClick={() => setChoosing("new")} />
      </div>
      <div role="status">
        {newer.length > 0 && (
          <div className="kasten-animation-newer">
            <span>Newer data for {listed(newer.map(labelOf))}</span>
            <Button size="sm" disabled={busy} onClick={() => update(newer.map((input) => input.name))}>
              Update
            </Button>
          </div>
        )}
      </div>
      {(asked.length > 0 || inputs.length > 0) && (
        <ul>
          {asked.map((one) => (
            <li key={`asked ${one.name}`} className="kasten-animation-input">
              <div className="kasten-animation-input-head">
                <span className="kasten-animation-input-name">{one.name}</span>
                <span className="kasten-animation-input-source">The program asks for {ASKS[one.kind]}</span>
                <Button size="sm" disabled={busy} aria-label={`Choose data for ${one.name}`} onClick={() => setChoosing({ asked: one })}>
                  Choose data
                </Button>
              </div>
            </li>
          ))}
          {inputs.map((input) => (
            <li key={input.name} className="kasten-animation-input">
              <div className="kasten-animation-input-head">
                <span className="kasten-animation-input-name" title={input.label ? `In the program: ${input.name}` : undefined}>
                  {labelOf(input)}
                </span>
                <span className="kasten-animation-input-source">{sourceWords(input, notes)}</span>
                <span className="kasten-animation-input-actions">
                  {(input.kind === "table" || input.kind === "picture") && <IconButton icon="edit" size="sm" label={`Choose data for ${labelOf(input)}`} disabled={busy} onClick={() => setChoosing({ input })} />}
                  {updatable.includes(input) && <IconButton icon="refresh" size="sm" label={`Update ${labelOf(input)}`} disabled={busy} onClick={() => update([input.name])} />}
                  <IconButton icon="trash" size="sm" label={`Remove ${labelOf(input)}`} disabled={busy} onClick={() => change((now) => now.filter((one) => one.name !== input.name), `Removed ${labelOf(input)}`)} />
                </span>
              </div>
              <Preview client={client} input={input} onValue={(value) => give(input.name, { input: { kind: input.kind, value } })} />
            </li>
          ))}
        </ul>
      )}
      {choosing && (
        <ChooseData
          client={client}
          name={choosing === "new" ? null : "input" in choosing ? labelOf(choosing.input) : choosing.asked.name}
          kind={choosing === "new" ? null : "input" in choosing ? choosing.input.kind : choosing.asked.kind}
          value={choosing !== "new" && "input" in choosing ? choosing.input.value : undefined}
          onChoose={choose}
          onClose={() => setChoosing(null)}
        />
      )}
    </section>
  );
}

function Preview({ client, input, onValue }: { client: VaultClient; input: AnimationInput; onValue(value: string): void }) {
  if (input.kind === "table") return <TablePreview client={client} input={input} />;
  if (input.kind === "picture") {
    const src = input.asset ? fileUrl(input.asset) : input.value?.startsWith("data:image/") ? input.value : null;
    return src ? <img src={src} alt="" /> : null;
  }
  return input.value === undefined ? null : <WordsField input={input} value={input.value} onValue={onValue} />;
}

/** A word or a number, changed where it stands: kept as the field is left or with Enter, and Escape puts the old one back. */
function WordsField({ input, value, onValue }: { input: AnimationInput; value: string; onValue(value: string): void }) {
  const [text, setText] = useState(value);
  const [kept, setKept] = useState(value);
  if (kept !== value) {
    // Changed elsewhere, or by an Undo: the field shows it, and the focus stays where it is.
    setKept(value);
    setText(value);
  }
  const number = input.kind === "number";
  const wrong = number && !isNumber(text);
  const keep = () => {
    const next = number ? text.trim() : text;
    if (!wrong && next !== value) onValue(next);
  };
  const more = {
    className: "ui-field",
    "aria-label": labelOf(input),
    value: text,
    onBlur: keep,
  };
  const escape = (event: React.KeyboardEvent) => {
    if (event.key !== "Escape" || text === value) return;
    // The panel stays open: this key was for the field.
    event.preventDefault();
    event.stopPropagation();
    setText(value);
  };
  if (value.includes("\n")) return <textarea {...more} className="ui-field kasten-animation-words" rows={3} onChange={(event) => setText(event.target.value)} onKeyDown={escape} />;
  return (
    <>
      <input
        {...more}
        inputMode={number ? "decimal" : undefined}
        aria-invalid={wrong || undefined}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) keep();
          else escape(event);
        }}
      />
      {wrong && <p role="alert">Write a number, such as 2.5</p>}
    </>
  );
}

const PREVIEW_ROWS = 3;
const PREVIEW_COLUMNS = 4;

function TablePreview({ client, input: { name, value, asset } }: { client: VaultClient; input: AnimationInput }) {
  const [read, setRead] = useState<{ asset: string; text: string | null } | null>(null);
  useEffect(() => {
    if (value !== undefined || !asset) return;
    let gone = false;
    client.assetTable(asset).then(
      (text) => !gone && setRead({ asset, text }),
      () => !gone && setRead({ asset, text: null }),
    );
    return () => {
      gone = true;
    };
  }, [client, value, asset]);
  const text = value ?? (read && read.asset === asset ? read.text : undefined);
  const [head = [], ...rows] = useMemo(() => (text ? readCsv(text) : []), [text]);
  if (text === undefined) return null;
  if (text === null) return <p className="text-12 text-muted">This file is not in the vault any more</p>;
  const columns = head.slice(0, PREVIEW_COLUMNS);
  const more = [`${rows.length} ${rows.length === 1 ? "row" : "rows"}`, ...(head.length > PREVIEW_COLUMNS ? [`${head.length} columns`] : [])].join(", ");
  return (
    <>
      <div className="kasten-animation-table">
        <table aria-label={`The first rows of ${name}`}>
          <thead>
            <tr>
              {columns.map((words, i) => (
                <th key={i} scope="col">
                  {words}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, PREVIEW_ROWS).map((row, r) => (
              <tr key={r}>
                {columns.map((_, c) => (
                  <td key={c}>{row[c] ?? ""}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-12 text-muted">{more}</p>
    </>
  );
}
