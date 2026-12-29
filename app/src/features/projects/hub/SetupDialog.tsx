// The setups a project can start from: the app's own and the person's, which
// are renamed and deleted here. What the chosen one would make is worked out by
// the core and shown before anything is written; adding it is one step that
// Undo takes back. It fills a project that is there already.

import "./new-project.css";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import type { SetupInfo, SetupPlan } from "../../../lib/vault/project-types";
import { Button } from "../../../ui/Button";
import { Modal } from "../../../ui/Modal";
import { focusIsLost } from "../../../ui/place";
import { useWorkspace } from "../../workspace/store";
import { addSetup, type SetupHome } from "./create-project";
import { SavedChoice } from "./SavedChoice";
import { describePlan } from "./setup-preview";

/** What the preview is showing for the choice. */
type Preview = { kind: "none" } | { kind: "working" } | { kind: "plan"; id: string; plan: SetupPlan } | { kind: "error"; message: string };

/** How long a choice rests before the core is asked, so going through them with the arrows asks once. */
const SETTLE_MS = 90;
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function SetupDialog({ project, onClose }: { project: SetupHome; onClose: () => void }) {
  const client = useWorkspace((s) => s.client);
  const title = useId();
  /** Null until they are read. */
  const [setups, setSetups] = useState<SetupInfo[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview>({ kind: "none" });
  const [busy, setBusy] = useState(false);
  const ask = useRef(0);

  const reload = useCallback(
    (live: () => boolean = () => true) =>
      Promise.resolve()
        .then(() => client?.listSetups())
        .then(
          (list) => {
            if (!live()) return;
            setSetups(list ?? []);
            // A setup that is gone (deleted here) is no longer the choice.
            setChosen((was) => (list?.some((s) => s.id === was) ? was : (list?.[0]?.id ?? null)));
          },
          (err: unknown) => {
            if (!live()) return;
            setSetups([]);
            setPreview({ kind: "error", message: message(err) });
          },
        ),
    [client],
  );
  useEffect(() => {
    let live = true;
    void reload(() => live);
    return () => {
      live = false;
    };
  }, [reload]);

  const setup = setups?.find((s) => s.id === chosen);
  const { folder } = project;
  useEffect(() => {
    const mine = ++ask.current;
    if (!setup || !client) return;
    setPreview((was) => (was.kind === "plan" && was.id === setup.id ? was : { kind: "working" }));
    const timer = setTimeout(() => {
      void Promise.resolve()
        .then(() => client.previewSetup(setup.id, { kind: "existing", folder }))
        .then(
          (plan) => mine === ask.current && setPreview({ kind: "plan", id: setup.id, plan }),
          (err: unknown) => mine === ask.current && setPreview({ kind: "error", message: message(err) }),
        );
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [client, setup, folder]);

  const ready = setup !== undefined && !busy && preview.kind !== "error";
  const add = async () => {
    if (!ready) return;
    setBusy(true);
    const made = await addSetup(project, setup);
    setBusy(false);
    if (made) onClose();
  };

  const builtIn = setups?.filter((s) => !s.saved) ?? [];
  const mine = setups?.filter((s) => s.saved) ?? [];
  // The arrow keys go through all of them, "Your setups" last.
  const choices = [...builtIn, ...mine];
  // The keyboard starts on the chosen one, once there is one.
  const radios = useRef<HTMLDivElement>(null);
  const there = setups !== null;
  const started = useRef(false);
  useEffect(() => {
    // Read again after a delete: the row that had the focus is gone.
    if (there && (!started.current || focusIsLost())) radios.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    started.current = there;
  }, [there, setups]);
  const onRadioKey = (event: KeyboardEvent<HTMLElement>) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (step === 0 || choices.length === 0) return;
    event.preventDefault();
    // The event is reused once it has been handled: keep the group itself.
    const group = event.currentTarget;
    const next = choices[(choices.findIndex((c) => c.id === chosen) + step + choices.length) % choices.length]!;
    setChosen(next.id);
    requestAnimationFrame(() => group.querySelector<HTMLElement>(`[data-choice="${next.id}"]`)?.focus());
  };

  return (
    <Modal labelledBy={title} onClose={onClose} className="ui-dialog kasten-hub-new">
      <form
        className="kasten-hub-new-form"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <h2 id={title} className="kasten-hub-new-title">
          Start “{project.title}” from a setup
        </h2>
        <div className="kasten-hub-new-field">
          <div ref={radios} role="radiogroup" aria-label="Start from" className="kasten-hub-choices" onKeyDown={onRadioKey}>
            <div role="presentation" className="kasten-hub-setups">
              {builtIn.map((choice) => (
                <button key={choice.id} type="button" role="radio" aria-checked={choice.id === chosen} data-choice={choice.id} tabIndex={choice.id === chosen ? 0 : -1} className="kasten-hub-setup" onClick={() => setChosen(choice.id)}>
                  <span className="kasten-hub-setup-icon" aria-hidden="true">
                    {choice.icon}
                  </span>
                  <span className="kasten-hub-setup-name">{choice.name}</span>
                  <span className="kasten-hub-setup-summary">{choice.summary}</span>
                </button>
              ))}
            </div>
            {mine.length > 0 && (
              <>
                <p role="presentation" className="kasten-hub-mine-heading">
                  Your setups
                </p>
                <div role="presentation" className="kasten-hub-setups">
                  {mine.map((item) => (
                    <SavedChoice key={item.id} setup={item} chosen={item.id === chosen} onChoose={() => setChosen(item.id)} onChanged={() => void reload()} />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        <section className="kasten-hub-plan" aria-label="What it makes" aria-live="polite">
          <PlanView preview={setup || preview.kind === "error" ? preview : { kind: there ? "none" : "working" }} />
        </section>

        <div className="ui-dialog-foot">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" tone="primary" disabled={!ready}>
            Add to the project
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function PlanView({ preview }: { preview: Preview }) {
  if (preview.kind === "none") return <p className="is-quiet">No setup is chosen.</p>;
  if (preview.kind === "working") return <p className="is-quiet">Working out what it makes…</p>;
  if (preview.kind === "error") return <p className="is-error">{preview.message}</p>;
  const text = describePlan(preview.plan);
  const lists: [string, string[]][] = [
    ["Pages", text.pages],
    ["Whiteboards", text.boards],
    ["Decks", text.decks],
    ["Diagrams", text.diagrams],
    ["Tag databases", text.databases],
  ];
  return (
    <>
      <p>It makes: {text.sentence}</p>
      <dl>
        {lists
          .filter(([, names]) => names.length > 0)
          .map(([heading, names]) => (
            <div key={heading}>
              <dt>{heading}</dt>
              <dd>{names.join(", ")}</dd>
            </div>
          ))}
      </dl>
      {text.kept > 0 && <p className="is-quiet">{text.kept === 1 ? "1 file is there already and stays" : `${text.kept} files are there already and stay`} as {text.kept === 1 ? "it is" : "they are"}.</p>}
    </>
  );
}
