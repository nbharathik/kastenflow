// The forms there are, to pick one by typing: all of the vault from Ctrl+K,
// a tag's own from its views. At the end a new form, for the tag or for one
// that is picked then.

import "./forms.css";

import { useEffect, useMemo, useState } from "react";

import { Icon } from "../../ui/Icon";
import { Modal } from "../../ui/Modal";
import { ErrorState } from "../../ui/States";
import { useTags } from "../tags/store";
import { useWorkspace } from "../workspace/store";
import { findForms, type FoundForm } from "./find";
import { makeForm, openForm } from "./open";

interface Row {
  id: string;
  label: string;
  detail: string;
  fresh?: true;
  run(): void;
}

export function FormPicker({ tag, project, onClose }: { tag: string | null; project: string | null; onClose(): void }) {
  const [forms, setForms] = useState<FoundForm[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const schemas = useTags((s) => s.schemas);

  useEffect(() => {
    const { client } = useWorkspace.getState();
    if (useTags.getState().schemas === null) void useTags.getState().load();
    if (!client) return;
    let live = true;
    findForms(client, tag ?? undefined).then(
      (found) => live && setForms(found),
      (err: unknown) => live && setFailed(err instanceof Error ? err.message : String(err)),
    );
    return () => {
      live = false;
    };
  }, [tag]);

  // Nothing to choose from: straight to the tag of a new one.
  const choosesTag = making || (tag === null && forms?.length === 0);
  const rows = useMemo<Row[]>(() => {
    const q = query.trim().toLowerCase();
    const then = (run: () => void) => () => {
      onClose();
      run();
    };
    const fits = (row: Row) => !q || `${row.label} ${row.detail}`.toLowerCase().includes(q);
    if (choosesTag) return (schemas ?? []).map((s): Row => ({ id: s.name, label: `#${s.name}`, detail: `${s.properties.length} ${s.properties.length === 1 ? "property" : "properties"}`, run: then(() => void makeForm(s.name, project)) })).filter(fits);
    if (forms === null) return [];
    const found = forms.map((form): Row => ({ id: form.path, label: form.title, detail: form.spec.tag ? `#${form.spec.tag}` : "", run: then(() => openForm(form.path)) })).filter(fits);
    const fresh: Row = { id: "new", label: tag ? `New form for #${tag}` : "New form…", detail: "", fresh: true, run: tag ? then(() => void makeForm(tag, project)) : () => (setMaking(true), setQuery(""), setActive(0)) };
    return [...found, fresh];
  }, [choosesTag, forms, schemas, query, tag, project, onClose]);
  const at = Math.min(active, Math.max(0, rows.length - 1));

  const label = choosesTag ? "New form for a tag" : "New with a form";
  return (
    <Modal label={label} onClose={onClose} plain className="kasten-form-picker">
      <input
        autoFocus
        role="combobox"
        aria-label={label}
        aria-expanded
        aria-controls="kasten-form-picker"
        aria-activedescendant={rows[at] ? `kasten-form-picker-${at}` : undefined}
        placeholder={choosesTag ? "Which tag do its pages get?" : "Pick a form"}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (rows.length > 0) setActive((at + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length);
          } else if (event.key === "Enter") {
            event.preventDefault();
            rows[at]?.run();
          }
        }}
      />
      {failed ? (
        <ErrorState title="The forms could not be read" message={failed} />
      ) : (
        <ul id="kasten-form-picker" role="listbox" aria-label={label}>
          {rows.map((row, i) => (
            <li key={row.id} id={`kasten-form-picker-${i}`} role="option" aria-selected={i === at} onMouseMove={() => i !== at && setActive(i)} onClick={row.run}>
              <Icon name={row.fresh ? "plus" : choosesTag ? "tag" : "list-plus"} className="size-4" />
              <span className="truncate">{row.label}</span>
              <span className="kasten-form-where">{row.detail}</span>
            </li>
          ))}
          {rows.length === 0 && <li className="kasten-form-none">{choosesTag ? (schemas === null ? "Reading the tags…" : "No tag with properties fits") : "Looking for forms…"}</li>}
        </ul>
      )}
    </Modal>
  );
}
