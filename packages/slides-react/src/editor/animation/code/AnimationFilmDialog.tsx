// Save as a film…: the kind is chosen here, and the film is made like any other file of the editor: how far it is and Cancel stand in
// the title bar, and the person can go on working meanwhile.

import type { FilmKind } from "@kasten-slides/animation";
import { type JSX, useEffect, useRef, useState } from "react";

import { playableOf } from "../../../animation/playable.ts";
import type { DialogProps } from "../../dialogs/types.ts";
import { makeFile } from "../../exporting/make-file.ts";
import { fileNameOf } from "../../session/exporting.ts";
import { TextButton } from "../../ui/Button.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { animationAt, lookOn, placeOf } from "../model.ts";
import { useFile } from "../use-file.ts";
import "../panel/animation-panel.css";

const KINDS: Record<FilmKind, { label: string; type: string }> = {
  mp4: { label: "MP4, plays everywhere", type: "video/mp4" },
  webm: { label: "WebM, for the web", type: "video/webm" },
  gif: { label: "GIF, a moving picture", type: "image/gif" },
};

export function AnimationFilmDialog({ session, ui, onClose }: DialogProps): JSX.Element {
  const place = useRef(placeOf(ui)).current;
  const element = useRef(place && animationAt(session.state, place)).current;
  const { animations } = session.host;
  const { open, problem } = useFile(animations, element?.src ?? "");
  const [kinds, setKinds] = useState<FilmKind[]>([]);
  const [kind, setKind] = useState<FilmKind | null>(null);
  useEffect(() => {
    let gone = false;
    void import("@kasten-slides/animation")
      .then(({ filmKinds }) => filmKinds())
      // A GIF needs nothing of the computer.
      .catch((): FilmKind[] => ["gif"])
      .then((found) => {
        if (gone) return;
        setKinds(found);
        setKind((now) => now ?? found[0] ?? "gif");
      });
    return () => {
      gone = true;
    };
  }, []);

  const save = () => {
    if (!open || !element || !kind) return;
    const { file, inputs, known, path } = open;
    const slide = session.deck.slides.find((s) => s.id === place?.slideId);
    void makeFile(
      session.host,
      async ({ signal, progress }) => {
        // The press on the button is the person's word that the program may run.
        if (!known) await animations?.allow(path, open.hash);
        const { filmOf } = await import("@kasten-slides/animation");
        const here = playableOf(element, file, inputs);
        const film = await filmOf(here.file, {
          kind,
          theme: await lookOn(session.deck.theme, slide),
          inputs: here.inputs,
          ...(signal ? { signal } : {}),
          onProgress: (part) => progress?.({ doing: "Drawing the film", done: Math.round(part * 100), total: 100 }),
        });
        return { file: { name: fileNameOf(file.settings.title, kind), bytes: new Uint8Array(await film.blob.arrayBuffer()), type: KINDS[kind].type }, warnings: [] };
      },
      ui.exporting,
    );
    onClose();
  };

  return (
    <Dialog
      title="Save as a film"
      width={360}
      onClose={onClose}
      footer={
        <>
          <TextButton onClick={onClose}>Cancel</TextButton>
          <TextButton primary disabled={!open || !kind} onClick={save}>
            {open && !open.known ? "Play and save" : "Save"}
          </TextButton>
        </>
      }
    >
      {problem || !element ? (
        <p className="ks-sp-hint is-error" role="alert">
          This animation cannot be opened. {problem}
        </p>
      ) : (
        <fieldset className="ks-an-films" aria-label="Kind of film">
          {kinds.map((each) => (
            <label key={each} className="ks-toggle">
              <input type="radio" name="ks-an-film" checked={kind === each} onChange={() => setKind(each)} />
              <span>{KINDS[each].label}</span>
            </label>
          ))}
        </fieldset>
      )}
      {open && !open.known ? <p className="ks-sp-hint">This animation has not been played on this computer yet. Making the film runs its program.</p> : null}
    </Dialog>
  );
}
