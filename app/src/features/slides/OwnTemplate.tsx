import { LayoutThumb } from "@kasten-slides/react";
import { DeckEngine, builtInLayouts, slidesLoaded } from "@kasten-slides/wasm";
import type { Deck } from "@kasten-slides/wasm";
import { useEffect, useMemo, useRef, useState } from "react";

import { fileUrl } from "../../lib/vault/file-url";
import type { DeckInfo } from "../../lib/vault/types";
import { IconButton } from "../../ui/Button";
import { useWorkspace } from "../workspace/store";
import { DeckThumb } from "./DeckThumb";
import { useDecks } from "./store";
import { telling } from "./telling";
import { type TemplateFile, duplicateTemplate, readTemplate, renameTemplate } from "./templates";

/** What the sample deck is called on its title slide. */
const SAMPLE_TITLE = "Your title";

/** Wide enough for a third of the widest design; what is over is cut. */
const LAYOUT_WIDTH = 150;

/** The deck a template's text makes for a purpose, to draw it; null when it makes none. */
function talkFrom(text: string, purpose: string): Deck | null {
  if (!slidesLoaded()) return null;
  try {
    const engine = DeckEngine.fromTemplate(text, SAMPLE_TITLE, false, 1, purpose);
    const { deck } = engine;
    engine.dispose();
    return deck;
  } catch {
    // The card shows the template's own slides instead.
    return null;
  }
}

/** A template of the person's own, read to draw it: the deck its file is, and the deck it makes for `purpose`; null while it is read (or when it cannot be). */
function useOwnTemplate(info: DeckInfo, purpose: string | undefined): { deck: Deck | null; talk: Deck | null } {
  const client = useWorkspace((s) => s.client);
  const [file, setFile] = useState<TemplateFile | null>(null);
  useEffect(() => {
    let live = true;
    if (!client || info.problem) return;
    void readTemplate(client, info.path).then(
      (read) => live && setFile(read),
      () => live && setFile(null),
    );
    return () => {
      live = false;
    };
  }, [client, info.path, info.modified, info.problem]);
  const talk = useMemo(() => (file && purpose ? talkFrom(file.text, purpose) : null), [file, purpose]);
  return { deck: file?.deck ?? null, talk };
}

const imageUrl = (path: string) => fileUrl(path) ?? undefined;

/** One template of the person's own: drawn with its first slide and the layouts it brings, picked with a click, and kept up with the actions beside its name. */
export function OwnTemplate({ info, purpose, on, tabbable, onPick, onLeave, failed }: { info: DeckInfo; purpose: string | undefined; on: boolean; tabbable: boolean; onPick(): void; onLeave(): void; failed(message: string): void }) {
  const { deck, talk } = useOwnTemplate(info, purpose);
  const client = useWorkspace((s) => s.client);
  const [renaming, setName] = useState<string | null>(null);
  // Settled once: Escape takes the field away, which may blur it, and must not keep the name after all.
  const settled = useRef(true);
  const setRenaming = (name: string | null) => {
    settled.current = name === null;
    setName(name);
  };
  // Beside the title slide: the layouts the person made, then the usual title and body, so a template says what it adds.
  const small = useMemo(() => {
    if (!deck) return [];
    let common: Set<string>;
    try {
      common = new Set(builtInLayouts());
    } catch {
      common = new Set();
    }
    const own = deck.theme.layouts.filter((layout) => !common.has(layout.name));
    const usual = deck.theme.layouts.filter((layout) => layout.name === "title-body");
    return [...own, ...usual].slice(0, 2);
  }, [deck]);

  const run = (job: Promise<unknown>) =>
    void job.then(
      () => useDecks.getState().load(),
      (error: unknown) => failed(error instanceof Error ? error.message : String(error)),
    );
  const rename = () => {
    if (settled.current) return;
    const title = renaming;
    setRenaming(null);
    if (client && title !== null && title.trim() && title.trim() !== info.title) run(renameTemplate(client, info.path, title));
  };

  const edit = () => {
    onLeave();
    useWorkspace.getState().openPath(info.path);
  };

  return (
    <div data-template={info.path} className="min-w-0">
      <button type="button" role="radio" aria-checked={on} aria-label={`${info.title} template`} tabIndex={tabbable ? 0 : -1} onClick={onPick} className="nd-design">
        <span className="nd-slides">
          <DeckThumb deck={talk ?? deck} frame="deck" hints={talk !== null} />
          <span>
            {talk
              ? telling(talk).map((index, i) => <DeckThumb key={i} deck={talk} index={index} frame="deck" hints />)
              : deck &&
                small.map((layout) => (
                  <span key={layout.name} className="block overflow-hidden bg-canvas">
                    <LayoutThumb deck={deck} layout={layout} width={LAYOUT_WIDTH} imageUrl={imageUrl} />
                  </span>
                ))}
          </span>
        </span>
      </button>
      <div className="flex h-8 items-center gap-2 pt-1">
        {renaming !== null ? (
          <input
            autoFocus
            aria-label={`Name of ${info.title}`}
            value={renaming}
            onChange={(event) => setRenaming(event.target.value)}
            onBlur={rename}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== "Escape") return;
              // Escape lets go of the name, not of the window.
              event.preventDefault();
              event.stopPropagation();
              if (event.key === "Enter") rename();
              else setRenaming(null);
            }}
            className="sh-name min-w-0 flex-1"
          />
        ) : (
          <span className="min-w-0 flex-1 truncate text-13 font-medium" title={info.title}>
            {info.title}
          </span>
        )}
        <span className="flex shrink-0" role="group" aria-label={`Actions for ${info.title}`}>
          <IconButton size="sm" icon="edit" label="Edit" title="Edit its slides and layouts" onClick={edit} />
          <IconButton size="sm" icon="text" label="Rename" onClick={() => setRenaming(info.title)} />
          <IconButton size="sm" icon="copy" label="Duplicate" onClick={() => client && run(duplicateTemplate(client, info.path, `${info.title} copy`))} />
          <IconButton size="sm" icon="trash" label="Trash" title="Move to Trash" onClick={() => run(useWorkspace.getState().trash(info.path))} />
        </span>
      </div>
    </div>
  );
}
