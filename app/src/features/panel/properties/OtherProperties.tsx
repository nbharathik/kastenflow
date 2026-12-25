// Properties no tag schema names, edited as text, or as a day where one stands,
// and "Add property".

import { useLayoutEffect, useRef, useState, type FormEvent } from "react";

import { DateField } from "../../../ui/DateField";
import { focusIsLost } from "../../../ui/place";
import { useWorkspace } from "../../workspace/store";
import { InlineInput } from "./fields";
import { asText, editableAsText, fromText, isDate, validKey } from "./values";

interface OtherPropertiesProps {
  keys: string[];
  props: Record<string, unknown>;
  onSave(key: string, value: unknown): void;
}

export function OtherProperties({ keys, props, onSave }: OtherPropertiesProps) {
  const [adding, setAdding] = useState(false);
  // Cancelled, the form gives the keyboard back to the button it took the place of.
  const [back, setBack] = useState(false);
  return (
    <section className="kasten-panel-section" aria-label="Other properties">
      <h3 className="kasten-panel-label">Other properties</h3>
      {keys.length > 0 && (
        <dl className="kasten-props">
          <OtherRows keys={keys} props={props} onSave={onSave} />
        </dl>
      )}
      {adding ? (
        <NewProperty
          taken={Object.keys(props)}
          onCancel={() => {
            setBack(true);
            setAdding(false);
          }}
          onAdd={(key, value) => {
            setAdding(false);
            onSave(key, value);
          }}
        />
      ) : (
        <button type="button" className="kasten-panel-add" autoFocus={back} onClick={() => setAdding(true)}>
          + Add property
        </button>
      )}
    </section>
  );
}

/** One row per property, in a `<dl className="kasten-props">`. */
export function OtherRows({ keys, props, onSave }: OtherPropertiesProps) {
  return keys.map((key) => <OtherRow key={key} name={key} value={props[key]} onSave={onSave} />);
}

function OtherRow({ name, value, onSave }: { name: string; value: unknown; onSave: OtherPropertiesProps["onSave"] }) {
  const cell = useRef<HTMLElement>(null);
  const day = isDate(value);
  // A day typed as text gets a day's field: the keyboard stays with the value.
  useLayoutEffect(() => {
    if (focusIsLost() && cell.current?.dataset.typing !== undefined) cell.current.querySelector("input")?.focus();
  }, [day]);
  return (
    <div data-item="" className="kasten-prop">
      <dt title={name}>{name}</dt>
      <dd
        ref={cell}
        onFocus={(e) => {
          if (e.target instanceof HTMLInputElement) e.currentTarget.dataset.typing = "";
        }}
      >
        {isDate(value) ? (
          <DateField value={value} label={name} time className="kasten-prop-input" placeholder="Empty" onChange={(next) => onSave(name, next ?? "")} />
        ) : editableAsText(value) ? (
          <InlineInput value={asText(value)} label={name} onCommit={(text) => onSave(name, fromText(text, value))} />
        ) : (
          <code className="kasten-prop-raw" title="Edit this value in the Markdown file">
            {asText(value)}
          </code>
        )}
        <button type="button" data-next="" className="kasten-prop-remove" aria-label={`Remove ${name}`} title={`Remove ${name}`} onClick={() => onSave(name, null)}>
          ×
        </button>
      </dd>
    </div>
  );
}

export function NewProperty({ taken, onAdd, onCancel }: { taken: string[]; onAdd(key: string, value: string): void; onCancel(): void }) {
  const [key, setKey] = useState("");
  const [value, setValue] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const name = key.trim();
    const { toast } = useWorkspace.getState();
    if (!validKey(name)) return toast("A property name has letters, digits, - and _, and starts with a letter");
    if (taken.includes(name)) return toast(`This page already has “${name}”`);
    onAdd(name, value.trim());
  };
  return (
    <form className="kasten-prop-new" aria-label="New property" onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && onCancel()}>
      <input className="kasten-prop-input" aria-label="Property name" placeholder="Name" autoFocus value={key} onChange={(e) => setKey(e.target.value)} />
      <input className="kasten-prop-input" aria-label="Property value" placeholder="Value" value={value} onChange={(e) => setValue(e.target.value)} />
      <div className="kasten-prop-new-actions">
        <button type="submit" className="kasten-panel-button is-primary">
          Add
        </button>
        <button type="button" className="kasten-panel-button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
