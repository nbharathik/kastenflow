// The places a replace can be asked for from here, and what looks and
// replaces in the one chosen.

import type { NoteMeta, VaultClient } from "../../../lib/vault/types";
import type { ReplaceScope } from "../../../lib/vault/replace-types";
import type { FindPlace } from "../../pages/editor/find/use-sub-page-find";
import { titleOf } from "../../workspace/names";
import { flushOpenPage } from "../../workspace/page/open-page";
import { replaceAsOne } from "../../workspace/page/sub-page-find";
import type { Choice } from "../../../ui/Segmented";

export type PlaceKind = ReplaceScope["kind"];

/** The longest project name a choice shows. */
const NAME_CHARS = 28;

const short = (name: string) => (name.length > NAME_CHARS ? `${name.slice(0, NAME_CHARS - 1).trimEnd()}…` : name);

/** The places to choose from: the one asked for, the project, and the whole vault. */
export function placesFor(asked: ReplaceScope, project: string | null | undefined): Partial<Record<PlaceKind, ReplaceScope>> {
  const slug = asked.kind === "project" ? asked.slug : project;
  return {
    ...(slug ? { project: { kind: "project", slug } } : {}),
    ...(asked.kind === "pages" ? { pages: asked } : {}),
    vault: { kind: "vault" },
  };
}

/** What each place is called. A project is named, so nobody replaces in the wrong one. */
export function choicesOf(places: Partial<Record<PlaceKind, ReplaceScope>>, notes: readonly NoteMeta[]): Choice<PlaceKind>[] {
  return Object.values(places).map((place): Choice<PlaceKind> => {
    if (place.kind === "vault") return { value: "vault", label: "Whole vault" };
    if (place.kind === "pages") return { value: "pages", label: place.paths.length === 1 ? "The page found" : `The ${place.paths.length.toLocaleString()} pages found` };
    const page = notes.find((n) => n.kind === "project" && n.project === place.slug);
    return { value: "project", label: `Project ${short(page ? titleOf(page) : place.slug)}` };
  });
}

/** Looks and replaces in `scope`, as the find bar does under a page. */
export const widePlace = (client: VaultClient, scope: ReplaceScope): FindPlace => ({
  // The page being typed in is written first, so what is found is what is on disk.
  find: async (spec, max) => {
    await flushOpenPage();
    return client.findWithin(scope, spec, max);
  },
  replace: (request) => replaceAsOne(() => client.replaceWithin({ scope, ...request })),
});
