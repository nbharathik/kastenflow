// The slides of a deck, drawn in a frame of their own (src/deck) and swiped
// through; as large as the screen when wished. What is written on them stands
// under it, for when they cannot be drawn.

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { hear, type FromFrame, type ToFrame } from "../deck/talk";
import { useApp } from "./context";
import { Icon } from "./parts";

/** The bibliography that citations on slides are written from. */
const REFERENCES = "sources/references.bib";

export function DeckFrame({ path, text, title }: { path: string; text: string; title: string }) {
  const { session } = useApp();
  const frame = useRef<HTMLIFrameElement>(null);
  const [open, setOpen] = useState<{ slides: number; width: number; height: number } | null>(null);
  const [trouble, setTrouble] = useState("");
  const [at, setAt] = useState(0);
  const [large, setLarge] = useState(false);
  const front = useRef(0);
  const whole = useRef<HTMLElement>(null);

  useEffect(() => {
    const say = (message: ToFrame) => frame.current?.contentWindow?.postMessage(message, location.origin);
    const { files } = session.get();
    return hear<FromFrame>(
      () => frame.current?.contentWindow ?? null,
      (message) => {
        if (message.say === "ready") {
          const bib = files.has(REFERENCES) ? session.file(REFERENCES).then((bytes) => new TextDecoder().decode(bytes)) : Promise.resolve("");
          void bib.catch(() => "").then((references) => say({ say: "deck", text, references, at: front.current }));
        } else if (message.say === "open") setOpen(message);
        else if (message.say === "trouble") setTrouble(message.why);
        else if (message.say === "at") setAt((front.current = message.slide));
        else {
          const { path: picture } = message;
          const sha = files.get(picture)?.sha;
          const found = sha ? session.pictures.address(picture, sha) : Promise.reject(new Error("not in the vault"));
          found.then(
            (address) => say({ say: "picture", path: picture, address }),
            () => say({ say: "picture", path: picture, address: null }),
          );
        }
      },
    );
  }, [session, text]);

  // The screen it stands on slides in and out, so nothing in it can cover the whole window; what is in the browser's top layer does. The
  // frame stays where it is in the page: moved, it would start again.
  useLayoutEffect(() => {
    const place = whole.current;
    if (!large || !place) return;
    place.setAttribute("popover", "manual");
    place.showPopover?.();
    return () => {
      place.hidePopover?.();
      place.removeAttribute("popover");
    };
  }, [large]);
  useEffect(() => {
    if (!large) return;
    const leave = (event: KeyboardEvent) => event.key === "Escape" && setLarge(false);
    addEventListener("keydown", leave);
    return () => removeEventListener("keydown", leave);
  }, [large]);

  if (trouble) return <p className="deck-trouble">The slides cannot be drawn here: {trouble}</p>;
  const go = (to: number) => frame.current?.contentWindow?.postMessage({ say: "go", to } satisfies ToFrame, location.origin);
  return (
    <section ref={whole} className={large ? "deck-frame large" : "deck-frame"} aria-label={`Slides of ${title}`}>
      <iframe ref={frame} key={path} src="./deck/index.html" title={`Slides of ${title}`} referrerPolicy="no-referrer" style={{ aspectRatio: open ? `${open.width} / ${open.height}` : "16 / 9" }} />
      <div className="deck-bar">
        <button type="button" aria-label="The slide before" disabled={!open || at === 0} onClick={() => go(at - 1)}>
          <Icon name="chevron" className="back" />
        </button>
        <span role="status">{open ? `${at + 1} of ${open.slides}` : "Getting the slides…"}</span>
        <button type="button" aria-label="The next slide" disabled={!open || at >= open.slides - 1} onClick={() => go(at + 1)}>
          <Icon name="chevron" />
        </button>
        <button type="button" aria-label={large ? "Back to the page" : "As large as the screen"} disabled={!open} onClick={() => setLarge(!large)}>
          <Icon name={large ? "shrink" : "expand"} />
        </button>
      </div>
    </section>
  );
}
