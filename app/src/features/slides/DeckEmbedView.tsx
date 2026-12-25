// A deck inside a page (`![[talk.deck]]`): its current slide, drawn as the
// Slides home draws a thumbnail but at the width of the page, with arrows and
// a count to look through it, and icons: keep this slide as the one the page shows, Present and Open. Nothing here edits the deck.

import { ScaledSlide, SlideBoundary, SlideView, citesWorks, followReferences } from "@kasten-slides/react";
import type { Deck } from "@kasten-slides/wasm";
import { useEffect, useState } from "react";

import { fileUrl } from "../../lib/vault/file-url";
import { IconButton } from "../../ui/Button";
import { ErrorLine } from "../../ui/States";
import { Wait } from "../../ui/Wait";
import type { DeckSlide } from "../pages/editor/links";
import { useWorkspace } from "../workspace/store";
import { presentFrom } from "./embed-present";
import { kastenHost } from "./kasten-host";
import { useDecks } from "./store";
import { Said } from "../../ui/Said";

const imageUrl = (path: string) => fileUrl(path) ?? undefined;

type Loaded = { status: "loading" } | { status: "failed"; message: string } | { status: "ready"; deck: Deck };

/** The deck at `path`, read again when its file changes. */
function useDeck(path: string, round: number): Loaded {
  const client = useWorkspace((s) => s.client);
  // The decks list is read again whenever a deck file changes.
  const modified = useDecks((s) => s.list.find((d) => d.path === path)?.modified);
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  useEffect(() => {
    if (!client) return;
    let live = true;
    client.deck(path).then(
      (file) => {
        if (!live) return;
        try {
          setLoaded({ status: "ready", deck: JSON.parse(file.text) as Deck });
        } catch {
          setLoaded({ status: "failed", message: "This deck could not be read." });
        }
      },
      (err: unknown) => live && setLoaded({ status: "failed", message: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      live = false;
    };
  }, [client, path, modified, round]);
  return loaded;
}

/** The slide, scaled to the width it is given. */
function Slide({ deck, at }: { deck: Deck; at: number }) {
  const slide = deck.slides[at];
  return (
    <div aria-hidden="true">
      <ScaledSlide size={deck.size} className="w-full bg-canvas">
        {slide && (
          <SlideBoundary size={deck.size} on={[slide]}>
            <SlideView deck={deck} slide={slide} number={at + 1} count={deck.slides.length} mode="thumbnail" imageUrl={imageUrl} />
          </SlideBoundary>
        )}
      </ScaledSlide>
    </div>
  );
}

/** Gives the page the vault's bibliography for as long as a deck that cites is in it: an open deck editor does so, and here there may be none. */
function useReferences(path: string, cites: boolean): void {
  const client = useWorkspace((s) => s.client);
  useEffect(() => {
    if (!client || !cites) return;
    return followReferences(kastenHost(client, path, "", () => {}));
  }, [client, path, cites]);
}

export function DeckEmbedView({ path, slide }: { path: string; slide?: DeckSlide }) {
  const [round, setRound] = useState(0);
  const loaded = useDeck(path, round);
  // Where the person has gone; until then it is the slide the page names, wherever that is in the deck by now.
  const [gone, setIndex] = useState<number | null>(null);
  const [chosen, setChosen] = useState(slide?.id ?? null);
  useReferences(path, loaded.status === "ready" && citesWorks(loaded.deck));
  if (loaded.status === "loading") return <Wait className="py-6 text-center" label="Opening the deck" />;
  if (loaded.status === "failed") return <ErrorLine className="px-3 py-6" message={loaded.message} onRetry={() => setRound((n) => n + 1)} />;
  const { deck } = loaded;
  const count = deck.slides.length;
  if (count === 0) return <p className="px-3 py-6 text-center text-13 text-muted">An empty deck.</p>;
  // The deck may have lost slides since the one shown was chosen.
  const named = chosen === null ? 0 : deck.slides.findIndex((one) => one.id === chosen);
  const at = Math.min(gone ?? Math.max(named, 0), count - 1);
  const kept = chosen !== null && at === named;
  const keep = () => {
    const next = kept ? null : (deck.slides[at]?.id ?? null);
    // It stays on this slide whichever the page names now.
    setIndex(at);
    if (slide?.choose(next)) setChosen(next);
  };
  const go = (to: number) => setIndex(Math.max(0, Math.min(count - 1, to)));
  const { client, openPath, toast } = useWorkspace.getState();
  const present = () => {
    // The deck in the page is then on the last slide shown.
    const land = (slide: string) => {
      const last = deck.slides.findIndex((one) => one.id === slide);
      if (last >= 0) setIndex(last);
    };
    if (client) void presentFrom(client, path, deck, at, toast, land).catch((err: unknown) => toast(`Presenting failed: ${err instanceof Error ? err.message : String(err)}`, "failed"));
  };
  return (
    <div
      className="kasten-deck-view"
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        go(at + (event.key === "ArrowRight" ? 1 : -1));
      }}
    >
      <Slide deck={deck} at={at} />
      <div className="flex h-8 items-center gap-1 border-t border-line px-2 text-13 text-muted">
        <IconButton icon="chevron-left" label="Previous slide" size="sm" disabled={at === 0} onClick={() => go(at - 1)} />
        <Said about="slide" className="min-w-12 text-center tabular-nums">
          {at + 1} / {count}
        </Said>
        <IconButton icon="chevron" label="Next slide" size="sm" disabled={at === count - 1} onClick={() => go(at + 1)} />
        <span className="flex-1" />
        {slide && count > 1 && <IconButton icon="pin" label={kept ? "Begin at the first slide again" : "Always show this slide here"} size="sm" active={kept} onClick={keep} />}
        <IconButton icon="present" label="Present from this slide" size="sm" onClick={present} />
        <IconButton icon="arrow-up-right" label="Open the deck" size="sm" onClick={() => openPath(path)} />
      </div>
    </div>
  );
}
