// Where a link goes on the site. Only pages that go out now, or are on the
// site already, are places to go to; of anything else nothing is known here
// but the words its link was written with.

import { vaultPath, type FileKind, type Picture, type Resolver, type Target } from "@kastenflow/web-viewer/render";

import type { PublishedNow, PublishSource } from "../types";
import { isPagePath, withoutPageEnding } from "../../../lib/vault/note-name";

export interface Place {
  path: string;
  id: string | null;
  title: string;
  /** From the site's root, ending in a slash. */
  address: string;
}

export const addressOf = (item: string, slug: string): string => (slug ? `${item}/${slug}/` : `${item}/`);

/** The way from the page at `from` to `to`, both from the site's root. */
export function relative(from: string, to: string): string {
  const here = from.split("/").slice(0, -1);
  const there = to.split("/");
  let same = 0;
  while (same < here.length && same < there.length - 1 && here[same] === there[same]) same++;
  return "../".repeat(here.length - same) + there.slice(same).join("/") || "./";
}

/** The last part of a path, as words. A text that is no path is given back as it is. */
export function lastPart(text: string): string {
  const plain = decoded(text.replace(/^[a-z][a-z0-9+.-]*:/i, "").replace(/[?#].*$/, "")).replace(/\\/g, "/").replace(/\/+$/, "");
  const parts = plain.split("/");
  const last = parts.pop() ?? "";
  const named = /^_project$/i.test(withoutPageEnding(last)) ? (parts.pop() ?? last) : last;
  return withoutPageEnding(named).replace(/\.(?:deck|canvas|drawio|ya?ml)$/i, "").trim();
}

/** Whether `[[text]]` was written by path. "Input / output" is a title, `projects/trip/plan` is not. */
const isPath = (text: string): boolean => /\S\/\S/.test(text) || isPagePath(text);

const KINDS: [RegExp, FileKind][] = [
  [/\.deck$/i, "deck"],
  [/\.canvas$/i, "board"],
  [/\.drawio$/i, "diagram"],
  [/^(?:.*\/)?tags\/.*\.ya?ml$/i, "database"],
  [/\.pdf$/i, "pdf"],
  [/\.(?:png|jpe?g|gif|webp|avif|svg|bmp|ico|heic)$/i, "picture"],
  [/\.(?:tex|sty|cls|bst|bib|csv|tsv|json|txt|zip|docx?|xlsx?|pptx?|mp[34]|wav|mov|webm|ya?ml|html?)$/i, "other"],
];
const kindOf = (path: string): FileKind | null => KINDS.find(([ending]) => ending.test(path))?.[1] ?? null;

const pathKey = (path: string) => withoutPageEnding(path.trim().toLowerCase());
const titleKey = (title: string) => title.trim().toLowerCase();

export class Places {
  private readonly byPath = new Map<string, Place>();
  private readonly byId = new Map<string, Place>();
  private readonly byTitle = new Map<string, Place>();
  private readonly files = new Map<string, string>();
  private readonly byName = new Map<string, string[]>();

  constructor(source: PublishSource, published: readonly PublishedNow[], files: readonly string[]) {
    // What goes out now comes first, so of two pages with one title a link finds the nearer.
    for (const page of source.pages) this.add({ ...page, address: addressOf(source.slug, page.slug) });
    for (const item of published) {
      if (item.slug === source.slug) continue;
      for (const page of item.pages) this.add({ ...page, address: addressOf(item.slug, page.slug) });
    }
    for (const path of files) {
      this.files.set(path.toLowerCase(), path);
      const name = path.split("/").pop()!.toLowerCase();
      this.byName.set(name, [...(this.byName.get(name) ?? []), path]);
    }
  }

  private add({ path, id, title, address }: Place): void {
    const place = { path, id, title, address };
    const first = <K>(map: Map<K, Place>, key: K) => void (map.has(key) || map.set(key, place));
    first(this.byPath, pathKey(path));
    if (id) first(this.byId, id);
    first(this.byTitle, titleKey(title));
  }

  at(path: string): Place | undefined {
    return this.byPath.get(pathKey(path));
  }

  /** A picture or diagram of the vault: by its path, beside the page, or by its name when only one has it. */
  private file(target: string, from: string): string | undefined {
    const beside = vaultPath(from, target);
    const exact = this.files.get(target.toLowerCase()) ?? (beside ? this.files.get(beside.toLowerCase()) : undefined);
    if (exact || target.includes("/")) return exact;
    const named = this.byName.get(target.toLowerCase()) ?? [];
    return named.length === 1 ? named[0] : named.find((path) => path.startsWith("assets/"));
  }

  /** The answers for the page at `from`. What is not on the site is "nowhere", with no more than the last part of its path. */
  resolver(from: string, cite?: Resolver["cite"]): Resolver {
    const note = (place: Place, heading: string): Target => ({ to: "note", path: place.path, title: place.title, ...(heading ? { heading } : {}) });
    const nowhere = (text: string): Target => ({ to: "nowhere", title: text });
    return {
      wiki: (target, heading) => {
        const kind = kindOf(target);
        const found = this.at(target) ?? this.byTitle.get(titleKey(target));
        if (found) return note(found, heading);
        if (kind) return { to: "file", kind, title: lastPart(target), path: this.file(target, from) ?? "" };
        return nowhere(isPath(target) ? lastPart(target) : target);
      },
      link: (href) => {
        const app = /^kasten:note\/([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/i.exec(href);
        if (app) {
          const place = this.byId.get(decoded(app[1]!));
          return place ? note(place, new URLSearchParams(app[2] ?? "").get("section") ?? decoded(app[3] ?? "")) : nowhere(href);
        }
        const [address = "", heading = ""] = href.split("#");
        const path = /^kasten:/i.test(href) ? null : vaultPath(from, address);
        const place = path ? this.at(path) : undefined;
        return place ? note(place, decoded(heading)) : nowhere(href);
      },
      picture: (src): Picture => {
        const path = vaultPath(from, src);
        const file = path ? this.files.get(path.toLowerCase()) : undefined;
        return file ? { from: "vault", path: file } : { from: "nowhere" };
      },
      ...(cite ? { cite } : {}),
    };
  }
}

export function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
