import type { SlidesHost } from "@kasten-slides/react";

import { said } from "../../lib/said";
import { canReadAloud, useLocalVoices } from "./local-voices";
import { useAloud } from "./state";

type Aloud = NonNullable<SlidesHost["aloud"]>;
type Notes = Parameters<Aloud["read"]>[0];

/** Reads the speaker notes of a slide of the deck at `path` aloud, and goes on with the next slide's. */
export function aloudHost(path: string): Pick<SlidesHost, "aloud"> {
  const reading = () => useAloud.getState().deck === path;
  return {
    aloud: {
      ready: canReadAloud,
      reading,
      watch(onChange) {
        const stops = [useLocalVoices.subscribe(onChange), useAloud.subscribe(onChange)];
        return () => stops.forEach((stop) => stop());
      },
      read(first, next) {
        void Promise.all([import("./player"), import("./notes"), import("./language")])
          .then(([{ startAloud }, { sentencesOfNotes }, { languageOf }]) => {
            const sourceOf = (notes: Notes | null): Parameters<typeof startAloud>[0] | null => {
              // Notes with no words in them (a lone line) are passed over.
              for (let now = notes; now; now = next()) {
                const lang = languageOf(now.markdown, navigator.language || "en");
                const lines = sentencesOfNotes(now.markdown, lang);
                if (lines.length > 0) return { label: now.label, deck: path, lang, lines, next: () => sourceOf(next()) };
              }
              return null;
            };
            const source = sourceOf(first);
            if (source) startAloud(source);
          })
          .catch(said("Could not start reading aloud"));
      },
      stop() {
        // The player is here once it reads, so this is quick.
        if (reading()) void import("./player").then((m) => m.stopAloud(), said("Could not stop reading aloud"));
      },
    },
  };
}
