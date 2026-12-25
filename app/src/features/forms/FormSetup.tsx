// Setting a form up, on the form itself: which properties it asks for, in
// which order, which of them must be filled in, and one line of help. Every
// change is written into the page at once, a step for Undo each.

import "./forms.css";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { say } from "../../lib/say";
import { Button } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Dropdown } from "../library/Dropdown";
import { schemaOf } from "../panel/properties/schemas";
import { useReorder } from "../tags/bar/use-reorder";
import { altMove, moveSort } from "../tags/sort-order";
import { useTags } from "../tags/store";
import { Glyph } from "../tags/views/table/icons";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import type { Changes, Part } from "../widgets/model/types";
import type { WidgetHost } from "../widgets/view/host";
import { formKey, moveDraft } from "./drafts";
import { askable, asksChange, fieldsOf, specOf, type Ask } from "./spec";

interface Props {
  part: Part;
  host: WidgetHost;
  onDone(): void;
  /** Shows the lines of the form to write in. */
  onText(): void;
}

export function FormSetup({ part, host, onDone, onText }: Props) {
  const spec = useMemo(() => specOf(part), [part]);
  const schemas = useTags((s) => s.schemas);
  const schema = schemaOf(schemas, spec.tag) ?? null;
  const own = useId();
  useEffect(() => {
    if (useTags.getState().schemas === null) void useTags.getState().load();
  }, []);

  const defs = askable(schema);
  const defOf = (key: string) => defs.find((def) => def.key.toLowerCase() === key.toLowerCase());
  const { asks } = spec;
  const missing = new Set(schemas === null ? [] : fieldsOf(spec, schema).missing);
  const others = defs.filter((def) => !asks.some((ask) => ask.key.toLowerCase() === def.key.toLowerCase()));

  const write = (changes: Changes) => host.change([], changes);
  const setAsks = (next: readonly Ask[]) => write(asksChange(next));
  const follow = useRef<string | null>(null);
  const place = (from: number, to: number) => {
    follow.current = asks[from]!.key;
    setAsks(moveSort(asks, from, to));
    say(`${asks[from]!.key}, ${to + 1} of ${asks.length}`, { about: "form order" });
  };
  const { list, onPointerDown } = useReorder<HTMLUListElement>("y", place);
  // A row that changes its place keeps the keyboard.
  useLayoutEffect(() => {
    if (follow.current === null) return;
    list.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(follow.current)}"]`)?.focus();
    follow.current = null;
  }, [asks, list]);
  const done = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    (done.current?.querySelector<HTMLElement>("[role=switch]") ?? done.current?.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
  }, []);

  const toggle = (key: string, on: boolean) => {
    follow.current = key;
    setAsks(on ? [...asks, { key, required: false }] : asks.filter((ask) => ask.key !== key));
  };
  const onRowKey = (event: KeyboardEvent, from: number) => {
    const to = event.altKey ? altMove(event.key, from) : null;
    if (to === null) return;
    event.preventDefault();
    event.stopPropagation();
    if (to >= 0 && to < asks.length) place(from, to);
  };

  const setTag = (tag: string) => {
    if (tag === spec.tag) return;
    const page = host.pagePath === null ? null : (noteAt(useWorkspace.getState().notes, host.pagePath)?.id ?? host.pagePath);
    if (page !== null) moveDraft(formKey(page, spec.tag), formKey(page, tag));
    write({ tag });
  };
  const tags = useMemo(() => [...new Set([...(spec.tag ? [spec.tag] : []), ...(schemas ?? []).map((s) => s.name)])].sort((a, b) => a.localeCompare(b)), [schemas, spec.tag]);

  const line = (key: string, type: string, on: boolean, at: number, more?: ReactNode) => (
    <li key={key} className={`kasten-form-ask${missing.has(key) ? " is-missing" : ""}`} data-reorder={on && asks.length > 1 ? "" : undefined}>
      <button type="button" role="switch" aria-checked={on} aria-label={key} aria-description={on && asks.length > 1 ? "Alt with an arrow key moves it" : undefined} data-key={key} onClick={() => toggle(key, !on)} onKeyDown={on ? (event) => onRowKey(event, at) : undefined}>
        <span className="kasten-form-grip" aria-hidden="true">
          {on && asks.length > 1 && <Icon name="grip" className="size-3.5" />}
        </span>
        <Glyph name={type} />
        <span className="truncate">{key}</span>
        <Icon name={on ? "eye" : "eye-off"} className="kasten-form-eye size-4" />
      </button>
      {more}
    </li>
  );

  return (
    <div
      ref={done}
      role="form"
      aria-label="Set up this form"
      className="kasten-form is-setup"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        event.stopPropagation();
        onDone();
      }}
    >
      <div className="kasten-form-row is-line">
        <span className="kasten-form-label">Adds pages with</span>
        <Dropdown label="Tag" value={spec.tag} display={spec.tag ? `#${spec.tag}` : "Choose a tag"} options={tags.map((tag) => ({ value: tag, label: `#${tag}` }))} onChange={setTag} />
      </div>
      <div className="kasten-form-row">
        <label htmlFor={`${own}-help`} className="kasten-form-label">
          Help, in one line
        </label>
        <HelpLine id={`${own}-help`} value={spec.help} onWrite={(help) => write({ help: help || null })} onEnter={onDone} />
      </div>
      <div className="kasten-form-row">
        <div className="kasten-form-label">Asks for the title, then</div>
        {asks.length > 0 && (
          <ul
            ref={list}
            className="kasten-form-asks"
            onPointerDown={onPointerDown}
            onMouseDown={(event) => {
              // The page would drag the whole block by it.
              const row = (event.target as Element).closest<HTMLElement>("[role=switch]");
              if (!row) return;
              event.preventDefault();
              row.focus({ preventScroll: true });
            }}
          >
            {asks.map((ask, at) =>
              missing.has(ask.key) ? (
                <li key={ask.key} className="kasten-form-ask is-missing" data-reorder="">
                  <span className="kasten-form-gone">
                    <Icon name="alert" className="size-4" />
                    <span>“{ask.key}” is no property of #{spec.tag} to fill in any more</span>
                  </span>
                  {others.length > 0 && <Dropdown label={`Ask for something else than ${ask.key}`} value="" display="Use another" options={others.map((def) => ({ value: def.key, label: def.key }))} onChange={(key) => setAsks(asks.map((one) => (one === ask ? { ...one, key } : one)))} />}
                  <Button tone="quiet" size="sm" aria-label={`Do not ask for ${ask.key}`} onClick={() => setAsks(asks.filter((one) => one !== ask))}>
                    Remove
                  </Button>
                </li>
              ) : (
                line(
                  ask.key,
                  defOf(ask.key)?.type ?? "text",
                  true,
                  at,
                  <label className="kasten-form-must">
                    <input type="checkbox" aria-label={`${ask.key} is required`} checked={ask.required} onChange={(event) => setAsks(asks.map((one) => (one === ask ? { ...one, required: event.target.checked } : one)))} />
                    Required
                  </label>,
                )
              ),
            )}
          </ul>
        )}
        {others.length > 0 && (
          <>
            <div className="kasten-form-label">Not asked</div>
            <ul className="kasten-form-asks">{others.map((def) => line(def.key, def.type, false, -1))}</ul>
          </>
        )}
        {schemas !== null && defs.length === 0 && spec.tag !== "" && <div className="kasten-form-help">#{spec.tag} has no properties yet. Add them in the tag’s “Properties”.</div>}
        <label className="kasten-form-tick">
          <input type="checkbox" checked={spec.body} onChange={(event) => write({ body: event.target.checked ? "yes" : null })} />
          <span>Ask for the page’s text too, last</span>
        </label>
      </div>
      <div className="kasten-form-foot">
        <Button tone="primary" onClick={onDone}>
          Done
        </Button>
        <Button tone="quiet" className="ml-auto" onClick={onText}>
          Edit as text
        </Button>
      </div>
    </div>
  );
}

/** Written once it is left, or Enter is pressed: not a step for every letter. */
function HelpLine({ id, value, onWrite, onEnter }: { id: string; value: string; onWrite(help: string): void; onEnter(): void }) {
  const [text, setText] = useState(value);
  const last = useRef(text);
  last.current = text;
  const write = () => {
    const next = last.current.replace(/\s+/g, " ").trim();
    if (next !== value) onWrite(next);
  };
  const latest = useRef(write);
  latest.current = write;
  useEffect(() => () => latest.current(), []);
  return (
    <input
      id={id}
      type="text"
      className="ui-field"
      placeholder="One entry for each book you finish"
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={write}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        write();
        onEnter();
      }}
    />
  );
}
