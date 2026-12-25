// "Save as action": a question that worked well, under a name, to be asked
// again from "/" and Ask AI. Words that change each time are selected and made
// a field; running the action asks for them, in the second dialog here.

import "./action-dialogs.css";

import { useId, useRef, useState, type FormEvent } from "react";

import { Button, IconButton } from "../../../ui/Button";
import { Modal } from "../../../ui/Modal";
import { useWorkspace } from "../../workspace/store";
import { undoCommitted } from "../../workspace/undo";
import { closeSaving, useActionDialogs } from "./dialogs";
import { dropField, fieldName, markField, MOST_FIELDS, nameFrom, renameField } from "./fields";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

function SaveAction({ question }: { question: string }) {
  const heading = useId();
  const hint = useId();
  const [name, setName] = useState(() => nameFrom(question));
  const [text, setText] = useState(question);
  const [fields, setFields] = useState<{ key: number; name: string }[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const next = useRef(0);
  const names = fields.map((f) => f.name);

  const make = () => {
    const now = box.current;
    const marked = now && markField(text, now.selectionStart, now.selectionEnd, names);
    if (!marked) return setProblem(names.length >= MOST_FIELDS ? `An action has at most ${MOST_FIELDS} fields` : "Select the words in the text first");
    setProblem(null);
    setText(marked.text);
    if (!names.includes(marked.name)) setFields([...fields, { key: next.current++, name: marked.name }]);
  };
  const rename = (key: number, was: string, typed: string) => {
    const name = fieldName(typed);
    setText(renameField(text, was, name));
    setFields(fields.map((f) => (f.key === key ? { ...f, name } : f)));
  };
  // A field whose words were deleted from the text is none.
  const used = names.filter((one) => text.includes(`{{${one}}}`));
  const unclear = names.some((one) => !one.trim()) ? "Give each field a name" : new Set(names).size < names.length ? "Two fields have the same name" : null;
  const ready = name.trim() !== "" && text.trim() !== "" && !unclear && !busy;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const { client, toast } = useWorkspace.getState();
    if (!ready || !client?.saveAiAction) return;
    setBusy(true);
    setProblem(null);
    try {
      // The file has a field's name without spaces at its ends, in both places.
      const words = used.reduce((all, one) => renameField(all, one, one.trim()), text);
      const saved = await client.saveAiAction(name.trim(), words, used.map((one) => one.trim()));
      toast(`Saved “${saved.title}”. Type / to use it.`, undoCommitted(saved.commit, { said: `Took the action “${saved.title}” back` }));
      closeSaving();
    } catch (err) {
      setProblem(message(err));
      setBusy(false);
    }
  };

  return (
    <Modal labelledBy={heading} onClose={closeSaving} className="ui-dialog">
      <form onSubmit={(event) => void save(event)}>
        <h2 id={heading} className="ui-dialog-title">
          Save as action
        </h2>
        <div className="ui-dialog-body space-y-3 text-13">
          <label className="block">
            <span className="mb-1 block text-12 font-medium text-muted">Name</span>
            <input autoFocus className="ui-field w-full" value={name} maxLength={100} autoComplete="off" disabled={busy} onFocus={(event) => event.currentTarget.select()} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-12 font-medium text-muted">What it asks</span>
            <textarea
              ref={box}
              className="ui-field kasten-action-words w-full"
              rows={Math.min(10, Math.max(4, text.split("\n").length + 1))}
              value={text}
              aria-describedby={hint}
              disabled={busy}
              onChange={(event) => setText(event.target.value)}
            />
          </label>
          <div className="flex items-center gap-2">
            {/* A press would take the selection's focus, and the words with it. */}
            <Button size="sm" icon="plus" disabled={busy} onMouseDown={(event) => event.preventDefault()} onClick={make}>
              Make a field
            </Button>
            <span id={hint} className="text-muted">
              Select words that change each time.
            </span>
          </div>
          {fields.length > 0 && (
            <ul className="space-y-1" aria-label="Fields">
              {fields.map((field) => (
                <li key={field.key} className="flex items-center gap-1">
                  <input className="ui-field min-w-0 flex-1" aria-label="Field name" value={field.name} autoComplete="off" disabled={busy} onChange={(event) => rename(field.key, field.name, event.target.value)} />
                  <IconButton
                    icon="close"
                    label={`Make “${field.name}” plain words`}
                    disabled={busy}
                    onClick={() => {
                      setText(dropField(text, field.name));
                      setFields(fields.filter((f) => f.key !== field.key));
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
          {(problem ?? unclear) && (
            <p role="alert" className="text-danger">
              {problem ?? unclear}
            </p>
          )}
        </div>
        <footer className="ui-dialog-foot">
          <Button onClick={closeSaving}>Cancel</Button>
          <Button type="submit" tone="primary" disabled={!ready}>
            {busy ? "Saving…" : "Save action"}
          </Button>
        </footer>
      </form>
    </Modal>
  );
}

function FillFields({ title, fields, done }: { title: string; fields: string[]; done(values: Record<string, string> | null): void }) {
  const heading = useId();
  const [values, setValues] = useState<Record<string, string>>({});
  const ready = fields.every((name) => values[name]?.trim());
  return (
    <Modal labelledBy={heading} onClose={() => done(null)} className="ui-dialog">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) done(values);
        }}
      >
        <h2 id={heading} className="ui-dialog-title">
          {title}
        </h2>
        <div className="ui-dialog-body space-y-3 text-13">
          {fields.map((name, at) => (
            <label key={name} className="block">
              <span className="mb-1 block text-12 font-medium text-muted">{name}</span>
              <input autoFocus={at === 0} className="ui-field w-full" value={values[name] ?? ""} autoComplete="off" onChange={(event) => setValues({ ...values, [name]: event.target.value })} />
            </label>
          ))}
        </div>
        <footer className="ui-dialog-foot">
          <Button onClick={() => done(null)}>Cancel</Button>
          <Button type="submit" tone="primary" disabled={!ready}>
            Continue
          </Button>
        </footer>
      </form>
    </Modal>
  );
}

export default function ActionDialogs() {
  const { saving, asking } = useActionDialogs();
  if (asking) return <FillFields key={asking.action.slug} title={asking.action.title} fields={asking.action.fields ?? []} done={asking.done} />;
  return saving === null ? null : <SaveAction question={saving} />;
}
