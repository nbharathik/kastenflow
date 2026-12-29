import "./keep.css";

import type { Deck } from "@kasten-slides/wasm";
import { memo, useEffect, useRef, useState } from "react";

import { relativeTime } from "../../../lib/dates";
import { Button, IconButton } from "../../../ui/Button";
import { Modal } from "../../../ui/Modal";
import { useWorkspace } from "../../workspace/store";
import { DeckThumb } from "../DeckThumb";
import { useInView } from "../use-in-view";
import { deckOfVersion } from "./bring-back";
import { useDrawTurn } from "./draw-turns";
import type { GivenVersion } from "./given";
import { bringVersionBack, deckFromVersion } from "./keep-acts";
import { slidesWord } from "./words";

const Slide = memo(function Slide({ deck, index }: { deck: Deck; index: number }) {
  const box = useRef<HTMLLIElement>(null);
  const near = useInView(box);
  const drawn = useDrawTurn(near);
  return (
    <li ref={box} aria-label={`Slide ${index + 1}`} style={{ aspectRatio: "16 / 9" }}>
      {drawn && <DeckThumb deck={deck} index={index} />}
    </li>
  );
});

interface Props {
  deck: string;
  version: GivenVersion;
  onClose(): void;
}

/** A kept version to look at: its slides, which cannot be changed here. */
export function VersionView({ deck, version, onClose }: Props) {
  const client = useWorkspace((s) => s.client);
  const [was, setWas] = useState<Deck | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!client) return;
    let live = true;
    setProblem(null);
    deckOfVersion(client, deck, version).then(
      (read) => live && setWas(read),
      (error: unknown) => live && setProblem(error instanceof Error ? error.message : String(error)),
    );
    return () => {
      live = false;
    };
  }, [client, deck, version, tries]);
  const doing = async (act: typeof bringVersionBack) => {
    setBusy(true);
    if (await act(deck, version)) onClose();
    else setBusy(false);
  };
  return (
    <Modal label={version.name} onClose={onClose} className="flex h-[min(820px,90vh)] w-[min(1080px,94vw)] flex-col p-5">
      <header className="flex items-center gap-2">
        <span className="min-w-0 flex-1">
          <h2 className="truncate text-16 font-semibold">{version.name}</h2>
          <span className="block text-12 text-muted">{["Kept", relativeTime(version.at), was ? `with ${slidesWord(was.slides.length)}` : ""].filter(Boolean).join(" ")}. To look at only.</span>
        </span>
        <Button disabled={busy || !was} onClick={() => void doing(deckFromVersion)}>
          New deck from it
        </Button>
        <Button tone="primary" disabled={busy || !was} onClick={() => void doing(bringVersionBack)}>
          Bring this version back
        </Button>
        <IconButton icon="close" label="Close" onClick={onClose} />
      </header>
      {problem ? (
        <p role="alert" className="flex items-center gap-2 py-3 text-13">
          The version could not be read: {problem}
          <Button size="sm" onClick={() => setTries((n) => n + 1)}>
            Try again
          </Button>
        </p>
      ) : (
        <div tabIndex={0} role="group" aria-label="Slides of this version" className="mt-4 min-h-0 flex-1 overflow-auto">
          <ol className="sk-slides">{was?.slides.map((slide, index) => <Slide key={slide.id} deck={was} index={index} />)}</ol>
        </div>
      )}
    </Modal>
  );
}
