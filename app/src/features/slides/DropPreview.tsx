import { SlideView } from "@kasten-slides/react/slide-view";
import { memo, useCallback, useEffect, useRef, useState } from "react";

import { useElementSize } from "../../lib/use-element-size";
import { fileUrl } from "../../lib/vault/file-url";
import { Button } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { useWorkspace } from "../workspace/store";
import { tell } from "./deck-bulk";
import { Stopped, makeDecks } from "./make-decks";
import { FIRST, type ReadDeck, readFile } from "./read-files";

/** One file: still being read, what it would become, or why it becomes nothing. */
type Looked = { state: "reading" } | { state: "read"; read: ReadDeck } | { state: "failed"; why: string };

const READING: Looked = { state: "reading" };

/** Reads the files one after the other, and lets go of all of them with the window. */
function useLooked(files: readonly File[], project: string | null): readonly Looked[] {
  const [looked, setLooked] = useState<readonly Looked[]>(() => files.map(() => READING));
  useEffect(() => {
    const { client } = useWorkspace.getState();
    if (!client) return;
    let live = true;
    const kept: ReadDeck[] = [];
    const look = async () => {
      for (const [at, file] of files.entries()) {
        if (!live) return;
        let now: Looked;
        try {
          const read = await readFile(client, file, project);
          // Closed while this one was read.
          if (!live) return read.dispose();
          kept.push(read);
          now = { state: "read", read };
        } catch (error) {
          now = { state: "failed", why: error instanceof Error ? error.message : String(error) };
        }
        if (live) setLooked((all) => all.map((each, i) => (i === at ? now : each)));
      }
    };
    void look();
    return () => {
      live = false;
      kept.forEach((read) => read.dispose());
    };
  }, [files, project]);
  return looked;
}

/** A slide of a deck that is not made yet, with the pictures that are still in its file. */
const Picture = memo(function Picture({ read, index }: { read: ReadDeck; index: number }) {
  const [box, room] = useElementSize<HTMLDivElement>();
  const { deck, pictures } = read;
  const imageUrl = useCallback((path: string) => pictures.get(path) ?? fileUrl(path) ?? undefined, [pictures]);
  const slide = deck.slides[index]!;
  return (
    <div ref={box} aria-hidden="true" className="dd-picture" style={{ aspectRatio: `${deck.size.w} / ${deck.size.h}` }}>
      {room.w > 0 && (
        <div style={{ width: deck.size.w, height: deck.size.h, transform: `scale(${room.w / deck.size.w})`, transformOrigin: "0 0" }}>
          <SlideView deck={deck} slide={slide} number={index + 1} count={read.slides} mode="thumbnail" imageUrl={imageUrl} />
        </div>
      )}
    </div>
  );
});

function FileRow({ file, looked }: { file: File; looked: Looked }) {
  const read = looked.state === "read" ? looked.read : null;
  return (
    <li className="min-w-0">
      <div className="dd-name">
        <span className="truncate font-medium" title={file.name}>
          {read?.title ?? file.name}
        </span>
        <span className="shrink-0 text-12 text-muted">{read ? (read.slides === 1 ? "1 slide" : `${read.slides.toLocaleString()} slides`) : looked.state === "reading" ? "Reading…" : ""}</span>
      </div>
      {looked.state === "failed" && <p className="dd-says text-danger">Cannot be read: {looked.why}</p>}
      {read && (
        <>
          <div className="dd-pictures">
            {read.deck.slides.slice(0, FIRST).map((slide, index) => (
              <Picture key={slide.id} read={read} index={index} />
            ))}
          </div>
          {read.lost.map((line) => (
            <p key={line} className="dd-says">
              {line}
            </p>
          ))}
        </>
      )}
    </li>
  );
}

/** What the dropped files would become; nothing is made until the person says so. */
export function DropPreview({ files, project, onClose }: { files: readonly File[]; project: string | null; onClose(): void }) {
  const looked = useLooked(files, project);
  const [progress, setProgress] = useState<string | null>(null);
  const making = progress !== null;
  const stopped = useRef(false);
  const ready = looked.flatMap((each) => (each.state === "read" ? [each.read] : []));
  const reading = looked.some((each) => each.state === "reading");
  const what = ready.length === 1 ? "deck" : `${ready.length.toLocaleString()} decks`;

  const make = async () => {
    const { client, openPath, toast } = useWorkspace.getState();
    if (!client || making) return;
    setProgress("Making…");
    try {
      const done = await makeDecks(client, ready, project, (at, part) => {
        if (stopped.current) throw new Stopped();
        setProgress(`${ready.length > 1 ? `Deck ${at + 1} of ${ready.length}, ` : ""}${Math.round(part * 100)}%`);
      });
      onClose();
      if (done.paths.length === 1 && ready.length === 1) openPath(done.paths[0]!);
      tell(done);
    } catch (error) {
      onClose();
      toast(error instanceof Error ? error.message : String(error), "failed");
    }
  };
  // Once decks are being made, leaving stops after the picture at hand; what is made by then is told, with its Undo.
  const leave = () => {
    if (making) stopped.current = true;
    else onClose();
  };

  return (
    <Modal label="Make decks of these files" onClose={leave} className="ui-dialog w-[min(100%,560px)]">
      <h2 className="ui-dialog-title">{files.length === 1 ? "Make a deck of this file" : `Make decks of these ${files.length.toLocaleString()} files`}</h2>
      <ul className="dd-files mt-3">
        {files.map((file, at) => (
          <FileRow key={at} file={file} looked={looked[at]!} />
        ))}
      </ul>
      <footer className="ui-dialog-foot">
        <span role="status" className="mr-auto text-12 text-muted">
          {progress}
        </span>
        <Button onClick={leave}>{making ? "Stop" : "Cancel"}</Button>
        <Button tone="primary" disabled={reading || making || ready.length === 0} onClick={() => void make()}>
          {ready.length === 0 ? "Make deck" : `Make ${what}`}
        </Button>
      </footer>
    </Modal>
  );
}
