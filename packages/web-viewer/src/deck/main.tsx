// The frame a deck's slides are drawn in, with the same engine as on the
// computer. It is a page of its own, loaded when a deck is opened, so that the
// page with the notes keeps its strict policy and stays small.

import { SlideView } from "@kasten-slides/react/slide-view";
import { DeckEngine, loadSlides, setReferences, type Deck, type Slide } from "@kasten-slides/wasm";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import { hear, type FromFrame, type ToFrame } from "./talk";
import "./deck.css";

const tell = (message: FromFrame) => parent.postMessage(message, location.origin);

/** Slides drawn on each side of the one in front; the others keep their place. */
const NEAR = 1;

/** A slide as it stands when all of it is there. */
const finalStep = (slide: Slide): number | undefined => ((slide.steps ?? 0) > 0 ? slide.steps : undefined);

function Slides({ deck, pictures, first, go }: { deck: Deck; pictures: ReadonlyMap<string, string>; first: number; go: { to: number } | null }) {
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(first);
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  const front = useRef(first);
  const show = useCallback((slide: number, smooth: boolean) => strip.current?.scrollTo({ left: slide * innerWidth, behavior: smooth ? "smooth" : "instant" }), []);

  useEffect(() => {
    // Turning the phone keeps the slide that was in front.
    const fit = () => {
      setSize({ w: innerWidth, h: innerHeight });
      requestAnimationFrame(() => show(front.current, false));
    };
    show(front.current, false);
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, [show]);
  useEffect(() => {
    if (go) show(go.to, !matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, [go, show]);
  useEffect(() => tell({ say: "at", slide: at }), [at]);

  const scale = Math.min(size.w / deck.size.w, size.h / deck.size.h);
  const imageUrl = (path: string) => pictures.get(path) || (ask(path), undefined);
  return (
    <div
      ref={strip}
      className="strip"
      tabIndex={0}
      aria-label="Slides"
      onScroll={(event) => {
        const now = Math.round(event.currentTarget.scrollLeft / innerWidth);
        front.current = now;
        setAt(now);
      }}
      onKeyDown={(event) => {
        const step = { ArrowRight: 1, PageDown: 1, " ": 1, ArrowLeft: -1, PageUp: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        show(Math.max(0, Math.min(deck.slides.length - 1, at + step)), true);
      }}
    >
      {deck.slides.map((slide, i) => (
        <section key={slide.id} aria-label={`Slide ${i + 1} of ${deck.slides.length}`} aria-hidden={i !== at || undefined}>
          {Math.abs(i - at) <= NEAR && (
            <div className="slide" style={{ width: deck.size.w * scale, height: deck.size.h * scale }}>
              <div style={{ width: deck.size.w, height: deck.size.h, transform: `scale(${scale})`, transformOrigin: "0 0" }}>
                <SlideView deck={deck} slide={slide} number={i + 1} count={deck.slides.length} step={finalStep(slide)} mode="thumbnail" imageUrl={imageUrl} />
              </div>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

/** Pictures asked for already: each only once. */
const asked = new Set<string>();
function ask(path: string): void {
  if (asked.has(path)) return;
  asked.add(path);
  tell({ say: "picture", path });
}

function Frame() {
  const [open, setOpen] = useState<{ deck: Deck; first: number } | null>(null);
  const [pictures, setPictures] = useState<ReadonlyMap<string, string>>(new Map());
  const [go, setGo] = useState<{ to: number } | null>(null);
  useEffect(() => {
    const ready = loadSlides();
    const stop = hear<ToFrame>(
      () => parent,
      (message) => {
        if (message.say === "go") setGo({ to: message.to });
        else if (message.say === "picture") setPictures((all) => new Map(all).set(message.path, message.address ?? ""));
        else
          ready
            .then(() => {
              setReferences(message.references || null);
              const { deck } = DeckEngine.open(message.text);
              setOpen({ deck, first: Math.min(message.at, Math.max(0, deck.slides.length - 1)) });
              tell({ say: "open", slides: deck.slides.length, width: deck.size.w, height: deck.size.h });
            })
            .catch((error: unknown) => tell({ say: "trouble", why: error instanceof Error ? error.message : String(error) }));
      },
    );
    tell({ say: "ready" });
    return stop;
  }, []);
  return open && <Slides deck={open.deck} pictures={pictures} first={open.first} go={go} />;
}

if (parent !== window) createRoot(document.getElementById("slides")!).render(<Frame />);
