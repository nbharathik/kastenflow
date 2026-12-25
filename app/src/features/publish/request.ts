// Asking for the publish dialog, from a page's or project's menu, the palette
// and the list of what is on the web; and what is published, for those menus.
// Only this small file is in the first window.

import { create } from "zustand";

import type { NoteMeta } from "../../lib/vault/types";
import type { MenuItem } from "../../shell/menu-types";
import type { Published, PublishedNow, PublishKind } from "./types";

export interface PublishRequest {
  kind: PublishKind;
  path: string;
  title: string;
  /** The name of what is on the web already, when the request comes from the list. */
  id?: string;
}

interface PublishState {
  request: PublishRequest | null;
  published: Published | null;
  ask(request: PublishRequest): void;
  close(): void;
  /** Reads again what is published. The last answer stays when it cannot be read, and the error goes to whoever asked. */
  load(): Promise<Published>;
  forget(): void;
}

export const usePublish = create<PublishState>()((set) => ({
  request: null,
  published: null,
  ask: (request) => set({ request }),
  close: () => set({ request: null }),
  async load() {
    const published = await (await (await import("./api")).publishApi()).published();
    set({ published });
    return published;
  },
  forget: () => set({ published: null, request: null }),
}));

/** The published item made from the file at `path`. */
export const itemAt = (published: Published | null, path: string): PublishedNow | undefined => published?.items.find((item) => item.path === path);

/** Where an item is on the web. */
export const addressOf = (published: Published | null, item: { slug: string }): string | null => (published?.site ? `${published.site.url}${item.slug}/` : null);

/** What of a note, project or deck the menus need to know. */
export type Publishable = Pick<NoteMeta, "path" | "kind" | "title">;

export const askToPublish = ({ path, kind, title }: Publishable): void => usePublish.getState().ask({ kind: kind === "project" || kind === "deck" ? kind : "page", path, title });

/** What the trash's notice adds when some of what went there can still be read on the web: "" when none can. */
export function stillOnTheWeb(paths: readonly string[]): string {
  const items = usePublish.getState().published?.items ?? [];
  return items.some((item) => paths.includes(item.path) || item.pages.some((page) => paths.includes(page.path))) ? ". It is still on the web: Published has the way to take it back" : "";
}

/** A note's row in its menus: "Publish to the web…", or "Published" once it is. */
export function publishItem(note: Publishable, icon: MenuItem["icon"]): MenuItem {
  const there = itemAt(usePublish.getState().published, note.path) !== undefined;
  return { label: there ? "Published on the web…" : "Publish to the web…", icon, onSelect: () => askToPublish(note) };
}
