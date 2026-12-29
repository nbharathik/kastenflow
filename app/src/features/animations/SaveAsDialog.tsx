// "Save as…" of one animation: a picture, a picture of each step, a film or a web page, into the Downloads folder. A film takes a
// while, so it says how far it is; Cancel, or closing the dialog, stops any of them.

import type { FilmKind } from "@kasten-slides/animation";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { type Choice, Segmented } from "../../ui/Segmented";
import { useWorkspace } from "../workspace/store";
import { filmKindsHere, saveFilm, saveSteps, saveStill, saveWebPage } from "./save-as";

type Kind = "picture" | "steps" | "film" | "page";
type Picture = "png" | "svg";

const KINDS: Choice<Kind>[] = [
  { value: "picture", label: "Picture" },
  { value: "steps", label: "Steps" },
  { value: "film", label: "Film" },
  { value: "page", label: "Web page" },
];
const PICTURES: Choice<Picture>[] = [
  { value: "png", label: "PNG" },
  { value: "svg", label: "SVG" },
];
const FILM_NAMES: Record<FilmKind, string> = { mp4: "MP4", webm: "WebM", gif: "GIF" };
const ABOUT: Record<Kind, string> = {
  picture: "The still picture, without the program.",
  steps: "A PNG for each step, without the program.",
  film: "All of it from beginning to end.",
  page: "It stays alive in a browser. The program and its numbers go along.",
};

export function SaveAnimation({ path, onClose }: { path: string; onClose: () => void }) {
  const client = useWorkspace((s) => s.client);
  const [kind, setKind] = useState<Kind>("picture");
  const [picture, setPicture] = useState<Picture>("png");
  const [films, setFilms] = useState<FilmKind[]>(["gif"]);
  const [chosen, setChosen] = useState<FilmKind | null>(null);
  const film = chosen ?? films[0]!;
  const [busy, setBusy] = useState(false);
  /** How far a film is, from 0 to 1. */
  const [part, setPart] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const work = useRef<AbortController | null>(null);
  const title = useId();

  useEffect(() => {
    let gone = false;
    void filmKindsHere().then((found) => !gone && setFilms(found));
    return () => {
      gone = true;
      work.current?.abort();
    };
  }, []);

  const save = async () => {
    if (!client || busy) return;
    const mine = new AbortController();
    const { signal } = mine;
    work.current = mine;
    setBusy(true);
    setPart(null);
    setProblem(null);
    try {
      let words: string;
      if (kind === "steps") {
        const places = await saveSteps(client, path, signal);
        words = places.length === 1 ? `Saved ${places[0]}` : `Saved ${places.length} pictures, the first as ${places[0]}`;
      } else if (kind === "film") words = `Saved ${await saveFilm(client, path, film, { signal, onProgress: (at) => !signal.aborted && setPart(at) })}`;
      else if (kind === "page") words = `Saved ${await saveWebPage(client, path, signal)}`;
      else words = `Saved ${await saveStill(client, path, picture, signal)}`;
      useWorkspace.getState().toast(words);
      if (!signal.aborted) onClose();
    } catch (error) {
      if (!signal.aborted) setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      if (work.current === mine) {
        setBusy(false);
        setPart(null);
      }
    }
  };
  /** Stops what is being made; the dialog stays, to choose something else. */
  const stop = () => {
    work.current?.abort();
    work.current = null;
    setBusy(false);
    setPart(null);
  };

  const words = kind === "film" ? "Making the film" : "Saving";
  return (
    <Modal labelledBy={title} onClose={onClose} className="ui-dialog">
      <h2 id={title} className="ui-dialog-title">
        Save the animation
      </h2>
      <div className="ui-dialog-body">
        <fieldset disabled={busy} className="contents">
          <Segmented radio label="Save as" value={kind} choices={KINDS} onChange={setKind} />
          {kind === "picture" && <Segmented radio label="Kind of picture" value={picture} choices={PICTURES} onChange={setPicture} />}
          {kind === "film" && <Segmented radio label="Kind of film" value={film} choices={films.map((value) => ({ value, label: FILM_NAMES[value] }))} onChange={setChosen} />}
        </fieldset>
        <p>{ABOUT[kind]}</p>
        {busy && (
          <div className="flex items-center gap-3">
            <span role="status">{words}…</span>
            <progress className="h-1.5 min-w-0 flex-1" max={1} value={part ?? undefined} aria-label={words} />
          </div>
        )}
        {problem && (
          <p role="alert" className="text-danger">
            It could not be saved. {problem}
          </p>
        )}
      </div>
      <footer className="ui-dialog-foot">
        <Button onClick={busy ? stop : onClose}>Cancel</Button>
        <Button tone="primary" disabled={busy || !client} onClick={() => void save()}>
          Save
        </Button>
      </footer>
    </Modal>
  );
}
