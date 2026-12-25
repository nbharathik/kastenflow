// What a deck's editor hands over: its slides to copy or keep, a kept one to insert, and the version that was given.

import type { KeepHost } from "@kasten-slides/react";
import { createElement, lazy, Suspense } from "react";

import type { VaultClient } from "../../../lib/vault/types";
import { slideTitle } from "../../review/deck/deck-changes";
import { useWorkspace } from "../../workspace/store";
import { askCopyTo, askSlides } from "./asks";
import { canKeepGiven, givenName } from "./given";
import { openDeck } from "./open-decks";
import type { SlideRef } from "./slide-ref";

/** A show shorter than this was a try, not a talk. */
const TALK_MS = 3 * 60_000;

const GivenVersions = lazy(() => import("./GivenVersions").then((m) => ({ default: m.GivenVersions })));

/** The slides of the deck open at `path`, as every list of slides names them. */
export function refsIn(path: string, ids: readonly string[]): SlideRef[] {
  const deck = openDeck(path)?.deck;
  if (!deck) return [];
  return deck.slides.flatMap((slide, at) => (ids.includes(slide.id) ? [{ deck: path, slide: slide.id, title: slideTitle(slide), deckTitle: deck.title, number: at + 1, of: deck.slides.length }] : []));
}

export function keepHost(client: VaultClient, path: string): KeepHost {
  return {
    copyTo: (slides) => askCopyTo(refsIn(path, slides)),
    keep(slides) {
      const refs = refsIn(path, slides);
      const [first] = refs;
      // Several go by their titles; they can be renamed where they are kept.
      if (refs.length > 1) void import("./keep-acts").then((acts) => acts.keep(refs));
      else if (first) askSlides({ kind: "keep", slide: first });
    },
    insert: (after) => askSlides({ kind: "insert", path, after }),
    ...(canKeepGiven(client)
      ? {
          version: () => askSlides({ kind: "version", path }),
          presented(ms: number) {
            if (ms < TALK_MS) return;
            const name = givenName();
            const run = () => void import("./keep-acts").then((acts) => acts.keepVersion(path, name));
            useWorkspace.getState().toast(`Keep the version you gave as “${name}”?`, { label: "Keep", run });
          },
          versions: ({ onDone }: { onDone(): void }) => createElement(Suspense, { fallback: null }, createElement(GivenVersions, { deck: path, onDone })),
        }
      : {}),
  };
}
