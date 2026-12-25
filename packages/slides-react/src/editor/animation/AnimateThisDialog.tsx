import { type FormEvent, type JSX, useId, useRef, useState } from "react";

import type { DialogProps } from "../dialogs/types.ts";
import { selectedElements } from "../session/scope.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { kindOf, suggestionsFor } from "./animate-kinds.ts";
import { animateThis } from "./animate-this.ts";
import "../dialogs/dialogs.css";
import "./animate-this.css";

/** One line about how the picked things should move, with a few ways that fit them. Left empty, the first of these is taken. */
export function AnimateThisDialog({ session, ui, onClose }: DialogProps): JSX.Element {
  // What was picked when it opened: the assistant may change the slide meanwhile.
  const [picked] = useState(() => selectedElements(session.state));
  const [how, setHow] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const form = useId();
  const kind = kindOf(picked);
  const ways = kind ? suggestionsFor(kind, picked) : [];
  const ask = session.host.animations?.ask;

  const send = (event: FormEvent): void => {
    event.preventDefault();
    const { host, deck, slide } = session;
    const request = animateThis({
      theme: deck.theme,
      slide,
      number: deck.slides.findIndex((one) => one.id === slide.id) + 1,
      size: deck.size,
      picked: picked.map((element) => element.id),
      how,
      deckPath: host.deckPath,
    });
    onClose();
    if (!request || !host.animations?.ask) return host.notify?.("There is nothing here to animate any more.", "failed");
    // The assistant's answer is seen where it answers, as with every other request to it.
    if (host.ai) ui.openDock("ai");
    host.animations.ask({ prompt: request.prompt });
  };

  return (
    <Dialog
      title="Animate this"
      width={440}
      onClose={onClose}
      footer={
        <>
          <TextButton onClick={onClose}>Cancel</TextButton>
          <TextButton primary type="submit" form={form} disabled={!kind || !ask}>
            Animate
          </TextButton>
        </>
      }
    >
      <form id={form} className="ks-dg-form" onSubmit={send}>
        <label className="ks-dg-field">
          <span className="ks-dg-label">How should it move?</span>
          <input ref={field} className="ks-input" data-autofocus="" value={how} placeholder={ways[0]} maxLength={500} onChange={(event) => setHow(event.target.value)} />
        </label>
        <div className="ks-at-ways" role="group" aria-label="Ways that fit">
          {ways.map((way) => (
            <button
              key={way}
              type="button"
              className="ks-at-way"
              aria-pressed={how === way}
              onClick={() => {
                setHow(way);
                field.current?.focus();
              }}
            >
              {way}
            </button>
          ))}
        </div>
      </form>
    </Dialog>
  );
}
