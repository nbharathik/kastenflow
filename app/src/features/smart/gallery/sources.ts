// What the block gallery offers comes from sources: the starters and
// templates of smart pages are one, the app's own widgets another. A source is
// registered when the window starts and asked only once a gallery opens, so
// this file holds nothing but the list and what an item is.

import type { IconName } from "../../../ui/Icon";

/** Where a pick goes. */
export interface GalleryTarget {
  /** Puts an embed at the spot the gallery was opened from: what stands between `![[` and `]]`. Left out when it was not opened from a page. */
  insert?(embed: string): void;
  /** The same for something that has to be made first: `waiting` stands at the spot until it is. */
  insertMade?(made: Promise<MadeEmbed | null>, waiting: string): void;
  /** The project of that page; null or left out for the library. */
  project?: string | null;
  /** The path of that page. */
  page?: string;
}

/** Something made for a page: what its embed says, and who hears that it was placed. */
export interface MadeEmbed {
  embed: string;
  /** Told once the embed stands in the page, with how to take it out again (false when the page is not in that editor any more); with null when there was no place left for it. */
  placed(takeOut: (() => boolean) | null): void;
}

/** What has to be turned on before an item can be used. */
export interface GalleryGate {
  /** One plain sentence: why it cannot be used yet. */
  text: string;
  /** What the button says ("Turn on smart pages"). */
  label: string;
  /** Turns it on; false when that did not work (whoever refused has said why). The gallery then goes on with the pick. */
  open(): Promise<boolean>;
}

export interface GalleryItem {
  /** Unique within its source. */
  id: string;
  name: string;
  /** One line: what it is for. */
  summary: string;
  /** The group it stands under ("Track", "Plan", "Show", "Yours", or one of its own). */
  group: string;
  /** A `widget` goes into a page, so it is offered only when the gallery was opened from one. */
  kind: "widget" | "smart" | "template";
  icon: IconName;
  /** A small drawing as SVG text, from the app's own files only: it is drawn as it is. */
  picture?: string;
  /** Words besides the name and the summary that find it. */
  words?: string;
  /** Asked when the item is picked and while it is shown; null when it can be used now. */
  gate?(target: GalleryTarget): GalleryGate | null;
  /** Makes or inserts it. The gallery has closed by then; a failure is said by the source. */
  run(target: GalleryTarget): Promise<void> | void;
}

export interface GallerySource {
  id: string;
  /** Read each time a gallery opens. */
  load(): Promise<GalleryItem[]>;
}

/** An item with the source it came from; `key` is unique in the gallery. */
export type GalleryEntry = GalleryItem & { key: string; source: string };

const sources = new Map<string, GallerySource>();

/** Adds a source, in place of one with the same id; returns how to take it out again. */
export function registerGallerySource(source: GallerySource): () => void {
  sources.set(source.id, source);
  return () => {
    if (sources.get(source.id) === source) sources.delete(source.id);
  };
}

export const gallerySources = (): GallerySource[] => [...sources.values()];

/** The items of one source as the gallery keeps them. */
export async function loadSource(source: GallerySource): Promise<GalleryEntry[]> {
  return (await source.load()).map((item) => ({ ...item, key: `${source.id}:${item.id}`, source: source.id }));
}
