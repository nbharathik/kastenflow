// Smart pages in the gallery: a card for each starter the app ships and each
// template of the person's own. From a page, a pick makes the smart page
// beside it and shows it at the spot; from anywhere else it makes and opens it.

import type { AuthorBackend } from "../author/backend";
import { newSmartPage } from "../author/flows";
import { makeSmartBeside } from "./in-place";
import type { GalleryItem, GallerySource } from "./sources";
import { loadStarters } from "./starters";
import { smartGate } from "./turn-on";

/** The drawing of each starter that has one. In this file's own chunk, so a gallery that opens has them at once. */
const PICTURES = import.meta.glob<string>("../../../smart-kit/starters/*/preview.svg", { query: "?raw", import: "default", eager: true });

const pictureOf = (id: string): string | undefined => PICTURES[`../../../smart-kit/starters/${id}/preview.svg`];

export const smartSource = (backend?: AuthorBackend): GallerySource => ({
  id: "smart",
  load: async () =>
    (await loadStarters(backend)).map((starter): GalleryItem => {
      const picture = starter.mine ? undefined : pictureOf(starter.id);
      return {
        id: starter.id,
        name: starter.name,
        summary: starter.summary,
        group: starter.group,
        kind: "smart",
        icon: starter.icon,
        words: `smart page ${starter.words}`,
        ...(picture ? { picture } : {}),
        gate: (target) => smartGate(target.project),
        async run(target) {
          const { insertMade, page } = target;
          if (insertMade && page !== undefined) insertMade(makeSmartBeside(page, starter.id, backend), `Making “${starter.name}”…`);
          else await newSmartPage(starter.id, backend, target.project);
        },
      };
    }),
});
