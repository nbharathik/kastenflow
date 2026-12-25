import type { Deck } from "@kasten-slides/wasm";
import { useEffect, useState } from "react";

import type { VoiceHost, VoiceTakes } from "./voice.ts";

/** How many of the deck's shown slides have a sound of the person's voice. */
export function useVoiced(host: VoiceHost | undefined, deck: Deck): number {
  const [takes, setTakes] = useState<VoiceTakes>({});
  const { id } = deck;
  useEffect(() => {
    let live = true;
    host?.list(id).then((found) => live && setTakes(found), () => {});
    return () => {
      live = false;
    };
  }, [host, id]);
  return deck.slides.filter((slide) => !slide.hidden && takes[slide.id]).length;
}
