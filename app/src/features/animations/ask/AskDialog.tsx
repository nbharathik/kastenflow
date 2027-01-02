// The box that asks for an animation in words: what it should show, the animation as it comes out, and a field that goes on in words.
// Nothing is in the vault until it is added to the page or saved; closing keeps what there is for the next time (session.ts).

import "./ask.css";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { said } from "../../../lib/said";
import { Button, IconButton } from "../../../ui/Button";
import { Chip } from "../../../ui/Chip";
import { Modal } from "../../../ui/Modal";
import { openProviders } from "../../chat/actions";
import type { AskRequest } from "../open";
import { DeckMenu } from "./DeckMenu";
import { keepFile, keepOnSlide } from "./keep";
import { DoingLine, Living, Remains } from "./parts";
import { askingOf, begin, forget, keyOf, make, saveChange, step, stopMaking, useAsking } from "./session";

/** Three ideas to start from: for an animation there is, for one about some text, and for a new one. */
export function ideasFor({ from, context }: Pick<AskRequest, "from" | "context">): string[] {
  if (from) return ["Larger words", "One more step at the end that sums it up", "Let people change one of the numbers"];
  if (context?.trim()) return ["Show this step by step", "Show how the parts work together", "Let people change a number and see what happens"];
  return ["How a binary search finds a number", "A pendulum you can swing", "What the slope of a line does"];
}

/** One line that grows to a few. Enter sends it, Shift+Enter starts a line. */
function Words({ label, value, disabled, onChange, onSend }: { label: string; value: string; disabled: boolean; onChange(words: string): void; onSend(): void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!disabled) box.current?.focus();
  }, [disabled, label]);
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    onSend();
  };
  return <textarea ref={box} className="ui-field is-wide" rows={Math.min(5, Math.max(1, value.split("\n").length, Math.ceil(value.length / 80)))} aria-label={label} placeholder={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} onKeyDown={onKey} />;
}

export function AskAnimation({ request, onClose }: { request: AskRequest; onClose: () => void }) {
  const key = keyOf(request);
  const state = useAsking((s) => s.by[key]) ?? askingOf(key);
  const { versions, at, doing, error, setup } = state;
  const heading = useId();
  const [words, setWords] = useState(state.words);
  /** Asked for another one while there is one. */
  const [anew, setAnew] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => void begin(request), [request]);
  // Words that led to nothing come back, to be changed.
  useEffect(() => {
    if (!doing && state.words) setWords(state.words);
  }, [doing, state.words]);

  const shown = versions[at];
  const changing = Boolean(shown) && !anew;
  const send = (what = words) => {
    if (!what.trim() || doing) return;
    setWords("");
    setAnew(false);
    void make(request, what, changing);
  };
  /** Runs what keeps the animation, and closes when it is kept. */
  const keep = async (work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
      forget(key);
      onClose();
    } catch (err) {
      said("Could not keep the animation")(err);
      setBusy(false);
    }
  };
  const add = () =>
    keep(async () => {
      if (request.from) return saveChange(key);
      if (!shown) return;
      const { client } = state;
      if (!request.insert || !client) return keepFile(shown);
      // The page's own Undo takes it out: a file in the trash would leave a gap there.
      const { path } = await client.createAnimation({ settings: shown.settings, code: shown.code, still: shown.still });
      request.insert(path, shown.settings.title);
    });

  const runs = Boolean(shown) && !shown?.result?.error;
  const changed = !request.from || at > 0;
  return (
    <Modal labelledBy={heading} onClose={onClose} className="kasten-animation-ask">
      <header className="kasten-animation-ask-head">
        <h2 id={heading}>{shown ? shown.settings.title : "Make an animation"}</h2>
        {versions.length > 1 && (
          <>
            <IconButton icon="undo" label="Back to the version before" disabled={at === 0 || Boolean(doing)} onClick={() => step(key, -1)} />
            <IconButton icon="redo" label="On to the next version" disabled={at === versions.length - 1 || Boolean(doing)} onClick={() => step(key, 1)} />
          </>
        )}
        <IconButton icon="close" label="Close" onClick={onClose} />
      </header>
      {shown ? <Living program={shown} /> : doing && <div className="kasten-animation-room">{<DoingLine now={doing} />}</div>}
      {shown && !doing && <Remains result={shown.result} />}
      {doing ? (
        <div className="kasten-animation-ask-row">
          <span className="is-wide">{shown && <DoingLine now={doing} />}</span>
          <Button icon="stop" onClick={() => stopMaking(key)}>
            Stop
          </Button>
        </div>
      ) : (
        <div className="kasten-animation-ask-row">
          <Words label={changing ? "Change it" : "What should it show?"} value={words} disabled={busy} onChange={setWords} onSend={send} />
          <IconButton icon="send" label={changing ? "Change it" : "Make it"} primary disabled={!words.trim() || busy} onClick={() => send()} />
        </div>
      )}
      {!doing && !words && (!shown || anew || (request.from && at === 0)) && (
        <div className="kasten-animation-ask-ideas" role="group" aria-label="Ideas">
          {ideasFor(anew ? { context: request.context } : request).map((idea) => (
            <Chip key={idea} onClick={() => send(idea)}>
              {idea}
            </Chip>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="text-13 text-danger">
          {error}
        </p>
      )}
      {setup && (
        <div className="kasten-animation-ask-row" role="alert">
          <p className="is-wide text-13 text-muted">Add an AI provider to write animations.</p>
          <Button
            onClick={() => {
              onClose();
              openProviders();
            }}
          >
            Set up in Settings
          </Button>
        </div>
      )}
      {shown && !doing && (
        <div className="kasten-animation-ask-row">
          {!request.from && !anew && (
            <Button tone="quiet" onClick={() => setAnew(true)}>
              New one
            </Button>
          )}
          <span className="is-wide" />
          {!request.from && runs && <DeckMenu disabled={busy} onPick={(deck) => void keep(() => keepOnSlide(shown, deck))} />}
          <Button tone="primary" disabled={!runs || !changed || busy} onClick={() => void add()}>
            {request.insert && !request.from ? "Add to page" : "Save"}
          </Button>
        </div>
      )}
    </Modal>
  );
}
