// One setting of a part, drawn by its type in the table of parts.

import { useEffect, useId, useRef, useState } from "react";

import { Button, IconButton } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { one, pick, yes, type SettingInfo } from "../model/table";
import type { Changes, Part } from "../model/types";
import { numberIn } from "../view/parts/typed";
import { FormulaInput } from "./FormulaInput";
import { onEnter, OptionInput, Switch, TextInput } from "./inputs";
import { settingName } from "./label";
import { changeEntry } from "./lists";

/** Entries drawn at once; a table of hundreds of rows is changed in the table or as text. */
const MOST_ENTRIES = 30;

interface Props {
  part: Part;
  root: Part;
  name: string;
  info: SettingInfo;
  change(changes: Changes): void;
}

export function SettingRow({ part, root, name, info, change }: Props) {
  const id = useId();
  const label = settingName(name, part.kind);
  const about = info.about.replaceAll("`", "");
  const value = one(part, name);
  const set = (next: string | null) => change({ [name]: next || null });

  if (info.repeat) return <Entries part={part} name={name} info={info} label={label} about={about} change={change} />;
  if (info.type === "formula")
    return (
      <div className="kasten-w-set-list">
        <label htmlFor={id} title={about}>
          {label}
        </label>
        <FormulaInput id={id} part={part} root={root} value={value ?? ""} onChange={set} />
      </div>
    );
  if (info.type === "yesno")
    return (
      <div className="kasten-w-set-row">
        <span title={about}>{label}</span>
        <Switch label={label} checked={yes(part, name)} onChange={(checked) => set(checked ? "yes" : "no")} />
      </div>
    );
  if (info.type === "choice" && info.options)
    return (
      <div className="kasten-w-set-row">
        <span title={about}>{label}</span>
        <OptionInput label={label} options={info.options} value={pick(part, name)} usual={info.default} onChange={set} />
      </div>
    );
  if (info.type === "moment")
    return (
      <div className="kasten-w-set-row">
        <label htmlFor={id} title={about}>
          {label}
        </label>
        {/* A widget writes a space between the day and the time, the field a T. */}
        <DateField id={id} label={label} time value={(value ?? "").replace(" ", "T")} onChange={(next) => set(next?.replace("T", " ") ?? null)} />
      </div>
    );
  const number = info.type === "number";
  return (
    <div className="kasten-w-set-row">
      <label htmlFor={id} title={about}>
        {label}
      </label>
      <TextInput id={id} title={about} inputMode={number ? "decimal" : undefined} aria-invalid={(number && !!value && numberIn(value) === null) || undefined} placeholder={info.default} value={value ?? ""} onChange={set} />
    </div>
  );
}

const ZONES = "kasten-w-set-zones";

/** Every time zone the computer knows, named by its city. */
function Zones() {
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return (
    <datalist id={ZONES}>
      {zones.map((zone) => (
        <option key={zone} value={`${zone.split("/").at(-1)!.replaceAll("_", " ")} = ${zone}`} />
      ))}
    </datalist>
  );
}

/** What stands on a line each: zones, options, rows, steps. */
function Entries({ part, name, info, label, about, change }: { part: Part; name: string; info: SettingInfo; label: string; about: string; change(changes: Changes): void }) {
  const list = useRef<HTMLDivElement>(null);
  const values = part.settings.filter((setting) => setting.key === name).map((setting) => setting.value);
  // A new entry stands here only, until something is typed in it.
  const [adding, setAdding] = useState(false);
  const shown = adding ? [...values.slice(0, MOST_ENTRIES), ""] : values.slice(0, MOST_ENTRIES);
  const over = values.length - MOST_ENTRIES;
  useEffect(() => {
    if (adding) [...(list.current?.querySelectorAll("input") ?? [])].at(-1)?.focus();
  }, [adding]);
  const type = (index: number, value: string) => {
    if (index >= values.length) setAdding(false);
    change(changeEntry(part, name, index, value));
  };
  const remove = (index: number) => {
    if (index >= values.length) setAdding(false);
    else change(changeEntry(part, name, index, null));
  };
  const mono = info.type === "calc";
  return (
    <div className="kasten-w-set-list" role="group" aria-label={label}>
      <span title={about}>{label}</span>
      {info.type === "zone" && <Zones />}
      <div ref={list} className="kasten-w-set-entries">
        {shown.map((value, i) => (
          <div key={i} className="kasten-w-set-entry">
            <TextInput aria-label={`${label}, ${i + 1}`} className={mono ? "is-mono" : ""} list={info.type === "zone" ? ZONES : undefined} value={value} onChange={(next) => type(i, next)} onKeyDown={onEnter(() => over <= 0 && setAdding(true))} />
            <IconButton size="sm" icon="close" label={`Remove ${value || "this line"}`} onClick={() => remove(i)} />
          </div>
        ))}
      </div>
      {over > 0 ? (
        <p className="kasten-w-set-note">{over} more. Edit as text to change them.</p>
      ) : (
        <Button tone="quiet" size="sm" icon="plus" disabled={adding} onClick={() => setAdding(true)}>
          Add
        </Button>
      )}
    </div>
  );
}
