// A form in a page, to be filled in with the keys alone: Tab from field to
// field, Enter adds the page, and the first field is ready for the next one.
// What is typed is in the drafts from the first letter on (drafts.ts), so
// this can go away and come back at any time.

import "./forms.css";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";

import { Button } from "../../ui/Button";
import { Kbd } from "../../ui/Kbd";
import { schemaOf } from "../panel/properties/schemas";
import { useTags } from "../tags/store";
import type { Part } from "../widgets/model/types";
import type { WidgetHost } from "../widgets/view/host";
import { titleOf } from "../workspace/names";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { addEntry } from "./add";
import { clear, drop, edit, formKey, keepBeside, moveDraft, putBack, stateOf, useForm } from "./drafts";
import { answerOf, BODY, check, isBlank, TITLE, withAnswer, wordsOf, type Answer, type Problem } from "./entry";
import { Field, TextField, type FieldProps } from "./fields";
import { onWanted, takeWanted } from "./open";
import { fieldsOf, specOf } from "./spec";
import { Glyph } from "../tags/views/table/icons";

/** Whether the keys are nowhere, or in the text of the page the form is in: then the first field may take them. */
function keysAreFree(form: HTMLElement): boolean {
  const at = document.activeElement;
  return !at || at === document.body || (at.matches(".ProseMirror") && at.contains(form));
}

/** Whether the page is a form and nothing else. */
const isOnlyForm = (body: string): boolean => /^\s*(`{3,}|~{3,})\s*widget\b(?:(?!\1)[\s\S])*\1\s*$/i.test(body);

export function FormBlock({ part, host }: { part: Part; host: WidgetHost }) {
  const spec = useMemo(() => specOf(part), [part]);
  const page = useWorkspace((s) => (host.pagePath === null ? undefined : noteAt(s.notes, host.pagePath)));
  const schemas = useTags((s) => s.schemas);
  const schema = schemaOf(schemas, spec.tag) ?? null;
  const known = useWorkspace((s) => schema !== null || s.notes.some((n) => n.tags.some((t) => t.toLowerCase() === spec.tag.toLowerCase())));
  const weekStart = usePrefs((s) => s.weekStart);
  const { fields, missing } = useMemo(() => fieldsOf(spec, schema), [spec, schema]);

  const [unread, setUnread] = useState(false);
  const load = useCallback(() => {
    if (useTags.getState().schemas !== null) return;
    void useTags
      .getState()
      .load()
      .then(() => setUnread(useTags.getState().schemas === null));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const byPath = formKey(host.pagePath ?? "", spec.tag);
  const key = formKey(page?.id ?? host.pagePath ?? "", spec.tag);
  // A page without an id gets one later on: what was typed goes along.
  useEffect(() => {
    moveDraft(byPath, key);
  }, [byPath, key]);
  const state = useForm(key);
  const { entry, round } = state;

  /** The fields left once, which say what is wrong; all of them once it was tried to add it. */
  const [left, setLeft] = useState<{ round: number; keys: ReadonlySet<string>; all: boolean }>({ round, keys: new Set(), all: false });
  const seen = left.round === round ? left : { round, keys: new Set<string>(), all: false };
  const { problems } = useMemo(() => check(fields, entry, weekStart), [fields, entry, weekStart]);
  const problemOf = (field: string): Problem | undefined => {
    const problem = problems.get(field);
    return problem && (seen.all || (seen.keys.has(field) && !problem.missing)) ? problem : undefined;
  };

  const root = useRef<HTMLDivElement>(null);
  const own = useId();
  const idOf = (field: string) => `${own}-${field}`;
  const focus = useCallback((field: string) => document.getElementById(`${own}-${field}`)?.focus(), [own]);

  // Another entry is in the fields: the first one has the keys, if the form had them.
  const drawn = useRef(round);
  const filling = useRef(false);
  useEffect(() => {
    if (drawn.current === round) return;
    drawn.current = round;
    if (filling.current) focus(TITLE);
  }, [round, focus]);

  const latest = useRef(host);
  latest.current = host;
  useEffect(() => {
    if (!host.fills) return;
    const begin = () => {
      const { pagePath, editable, settings } = latest.current;
      const wanted = editable && pagePath !== null ? takeWanted(pagePath) : null;
      if (wanted === "setup") settings?.();
      else if (wanted === "fill" || (editable && isOnlyForm(latest.current.pageBody()) && root.current && keysAreFree(root.current))) focus(TITLE);
    };
    // Once the page around it has settled where its own caret goes.
    const timer = setTimeout(begin, 60);
    const stop = onWanted(begin);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [host.fills, focus]);

  const change = (field: string, was: number, next: Answer) => {
    // A field that is taken away with its entry has a last word; it is not about the next one.
    const now = stateOf(key);
    if (now.round === was) edit(key, withAnswer(now.entry, field, next));
  };

  const add = () => {
    const now = stateOf(key);
    if (!host.fills || schemas === null || spec.tag === "") return;
    const checked = check(fields, now.entry, weekStart);
    const [first] = checked.problems.keys();
    if (first !== undefined) {
      setLeft({ round: now.round, keys: new Set(), all: true });
      focus(first);
      return;
    }
    filling.current = true;
    void addEntry(key, checked, { tag: spec.tag, fields, project: page?.project ?? null });
  };

  const empty = () => {
    const was = stateOf(key).entry;
    clear(key);
    focus(TITLE);
    useWorkspace.getState().toast("Cleared the form", { label: "Undo", run: () => (keepBeside(key, { id: `cleared-${Date.now()}`, entry: was, why: "Cleared before" }), true) });
  };
  const discard = (id: string) => {
    const gone = drop(key, id);
    if (gone) useWorkspace.getState().toast(`Discarded “${gone.entry.title}”`, { label: "Undo", run: () => (keepBeside(key, gone), true) });
  };

  const row = (field: string, label: ReactNode, required: boolean, draw: (aria: FieldProps["aria"]) => ReactNode, bare = false) => {
    const problem = problemOf(field);
    const id = idOf(field);
    return (
      <div key={`${field} ${round}`} className="kasten-form-row" onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setLeft((was) => (was.round === round ? { ...was, keys: new Set(was.keys).add(field) } : { round, keys: new Set([field]), all: false }))}>
        {!bare && (
          <label htmlFor={id} className="kasten-form-label">
            {label}
            {required && (
              <span className="kasten-form-needed" aria-hidden="true">
                required
              </span>
            )}
          </label>
        )}
        {draw({ ...(problem ? { "aria-invalid": true, "aria-describedby": `${id}-wrong` } : {}), ...(required ? { "aria-required": true } : {}) })}
        {problem && (
          <p id={`${id}-wrong`} role="alert" className="kasten-form-wrong">
            {problem.text}
          </p>
        )}
      </div>
    );
  };

  const waiting = state.sent.filter((one) => one.why !== null);
  const typedGone = missing.map((name) => wordsOf(answerOf(entry, name))).filter(Boolean);
  const remark =
    spec.tag === ""
      ? "This form has no tag yet, so it cannot add pages"
      : unread
        ? "The properties of the tag could not be read"
        : schemas !== null && !known
          ? `No page has the tag #${spec.tag}, and it has no properties. It may have been renamed`
          : schemas !== null && missing.length > 0
            ? `#${spec.tag} has no ${missing.map((name) => `“${name}”`).join(", ")} to fill in any more${typedGone.length > 0 ? `. Typed for it: ${typedGone.join("; ")}` : ""}`
            : null;

  return (
    <div
      ref={root}
      role="form"
      aria-label={spec.title || (page ? titleOf(page) : `New page with #${spec.tag}`)}
      className="kasten-form"
      inert={!host.fills}
      onFocus={() => (filling.current = true)}
      onBlur={(event) => (filling.current = event.relatedTarget === null || event.currentTarget.contains(event.relatedTarget))}
      onKeyDownCapture={(event) => {
        if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        add();
      }}
      onKeyDown={(event) => {
        // Enter in a line adds; in the text it is a new line, on a button that button's.
        if (event.key !== "Enter" || event.defaultPrevented || event.shiftKey || event.altKey || event.nativeEvent.isComposing || !(event.target instanceof HTMLInputElement)) return;
        event.preventDefault();
        event.stopPropagation();
        add();
      }}
    >
      {spec.title && spec.title !== (page && titleOf(page)) && <p className="kasten-form-title">{spec.title}</p>}
      {spec.help && <p className="kasten-form-help">{spec.help}</p>}
      {remark && (
        <div className="kasten-form-remark" role="status">
          <span>{remark}</span>
          {unread ? (
            <Button tone="quiet" size="sm" onClick={load}>
              Try again
            </Button>
          ) : (
            host.settings && (
              <Button tone="quiet" size="sm" onClick={host.settings}>
                Set up the form
              </Button>
            )
          )}
        </div>
      )}
      {waiting.map((one) => (
        <div key={one.id} className="kasten-form-remark is-waiting" role="status">
          <span>
            “{one.entry.title || "Untitled"}”: {one.why}
          </span>
          <Button tone="quiet" size="sm" onClick={() => (putBack(key, one.id), focus(TITLE))}>
            Put it in the form
          </Button>
          <Button tone="quiet" size="sm" onClick={() => discard(one.id)}>
            Discard
          </Button>
        </div>
      ))}
      {row(TITLE, "Title", true, (aria) => (
        <input id={idOf(TITLE)} type="text" autoComplete="off" className="ui-field" {...aria} value={entry.title} onChange={(event) => edit(key, { ...stateOf(key).entry, title: event.target.value })} />
      ))}
      {fields.map(({ def, required }) =>
        row(
          def.key,
          <>
            <Glyph name={def.type} />
            <span className="truncate">{def.key}</span>
          </>,
          required,
          (aria) => <Field id={idOf(def.key)} def={def} answer={answerOf(entry, def.key)} onChange={(next) => change(def.key, round, next)} aria={aria} />,
          def.type === "checkbox",
        ),
      )}
      {(spec.body || entry.body !== "") && row(BODY, "Text", false, (aria) => <TextField id={idOf(BODY)} value={entry.body} onChange={(body) => edit(key, { ...stateOf(key).entry, body })} aria={aria} />)}
      {state.why && (
        <p role="alert" className="kasten-form-wrong">
          Not added: {state.why}
        </p>
      )}
      <div className="kasten-form-foot">
        <Button tone="primary" disabled={schemas === null || spec.tag === ""} onClick={add}>
          Add
        </Button>
        <span className="kasten-form-keys">
          <Kbd keys={spec.body ? "Mod+Enter" : "Enter"} />
        </span>
        {!isBlank(entry) && (
          <Button tone="quiet" className="ml-auto" onClick={empty}>
            Clear
          </Button>
        )}
      </div>
    </div>
  );
}

