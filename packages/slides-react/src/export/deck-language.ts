// The language an exported file says it is in: the one a person picked in Page setup, else the one its words show clearly.

import type { Deck } from "@kasten-slides/wasm";

import { slideTitle } from "../editor/dialogs/slide-title.ts";
import { withoutClicks } from "../present/notes.tsx";
import { languageOf } from "./language.ts";

/** Everything the deck says, to tell its language by. */
const textOf = (deck: Deck): string => `${deck.title} ${deck.slides.map((slide) => `${slideTitle(slide)} ${withoutClicks(slide.notes ?? "")}`).join(" ")}`;

/** The language's code, or null when nobody said one and the words do not tell. */
export const deckLanguage = (deck: Deck): string | null => deck.present.language ?? languageOf(textOf(deck));
