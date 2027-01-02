// Where the links of an exported page go: the same rules as the app's own (`workspace/links.ts`), answered as plain data.

import type { FileKind, Picture, Resolver, Target } from "@kastenflow/web-viewer/render";

import { parseKastenLink } from "../../../lib/kasten-links";
import { resolveLink } from "../../../lib/vault/assets";
import type { NoteMeta } from "../../../lib/vault/types";
import { iconGlyph } from "../../pages/page/emoji";
import { directoryOf, placeOf } from "../../workspace/links";
import { titleOf } from "../../workspace/names";
import { extensionOf, pictureType } from "../pictures";

/** The files of the vault that are no notes: decks, whiteboards, diagrams, databases, and whatever a page links. */
export interface VaultFiles {
  decks: readonly { path: string; title: string }[];
  boards: readonly { path: string; title: string }[];
  diagrams: readonly { path: string; title: string }[];
  databases: readonly { name: string; path: string }[];
}

/** A page's icon as a character: one chosen by name is its emoji, and a line icon, which is a drawing of the app's, is none. */
export function iconOf(note: NoteMeta): string | null {
  const glyph = note.icon ? iconGlyph(note.icon) : "";
  return glyph && !glyph.startsWith("icon:") ? glyph : null;
}

export type CiteName = (key: string) => { who: string; year: string; title: string } | null;

const KINDS: Record<string, FileKind> = { deck: "deck", canvas: "board", drawio: "diagram", pdf: "pdf", tex: "latex" };
const fileName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

function kindOfFile(path: string): FileKind {
  if (/\.drawio\.svg$/i.test(path)) return "diagram";
  return KINDS[extensionOf(path)] ?? (pictureType(path) ? "picture" : "other");
}

/** The one of `list` that `target` names: by its path, its file name, else its title. */
function named<T extends { path: string; title: string }>(list: readonly T[], target: string): T | undefined {
  const lower = target.toLowerCase();
  const stem = lower.replace(/\.[a-z]+$/, "");
  return list.find((f) => f.path.toLowerCase() === lower) ?? list.find((f) => f.path.toLowerCase().endsWith(`/${lower}`)) ?? list.find((f) => f.title.toLowerCase() === stem);
}

export function resolverFor(note: NoteMeta, notes: readonly NoteMeta[], files: VaultFiles, cite: CiteName): Resolver {
  const dir = directoryOf(notes);
  const place = placeOf(note);

  const noteTarget = (to: NoteMeta, heading: string): Target => {
    const icon = iconOf(to);
    return { to: "note", path: to.path, title: titleOf(to), ...(icon ? { icon } : {}), ...(heading ? { heading } : {}) };
  };

  function fileTarget(path: string): Target {
    const kind = kindOfFile(path);
    const list = kind === "deck" ? files.decks : kind === "board" ? files.boards : kind === "diagram" ? files.diagrams : [];
    const known = named(list, path);
    return { to: "file", path: known?.path ?? path, kind, title: known?.title ?? fileName(path) };
  }

  return {
    wiki(target, heading) {
      const database = /^tags\/([^/]+)\.ya?ml$/i.exec(target.trim());
      if (database) {
        const known = files.databases.find((d) => d.path.toLowerCase() === target.trim().toLowerCase() || d.name.toLowerCase() === database[1]!.toLowerCase());
        return { to: "tag", tag: known?.name ?? database[1]!, ...(heading ? { view: heading } : {}) };
      }
      if (/\.(?!md$)[a-z0-9]{1,8}$/i.test(target) && (target.includes("/") || !dir.titled(target).length)) {
        // `../assets/map.png` is written from the page, `assets/map.png` from the vault; `map.png` alone is a picture in assets/.
        if (!target.includes("/") && kindOfFile(target) === "picture") return fileTarget(`assets/${target}`);
        const path = target.startsWith(".") ? (resolveLink(note.path, target) ?? target) : target;
        return fileTarget(path);
      }
      const found = dir.resolve(target, place);
      if (!found) return { to: "nowhere", title: target };
      return "note" in found ? noteTarget(found.note, heading) : { to: "choice", title: target, choices: found.choices.map((n) => ({ path: n.path, title: titleOf(n) })) };
    },
    link(href) {
      if (href.startsWith("#")) return { to: "heading", heading: safe(href.slice(1)) };
      const own = parseKastenLink(href);
      if (own?.kind === "note") {
        const to = notes.find((n) => n.id === own.id);
        return to ? noteTarget(to, own.heading ?? "") : { to: "nowhere", title: "A page that is not here" };
      }
      if (own?.kind === "pdf" || own?.kind === "board") return fileTarget(own.path);
      if (own?.kind === "deck") return fileTarget(own.ref);
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href.trim())) return { to: "nowhere", title: href };
      const [address = "", heading = ""] = href.split("#");
      const path = resolveLink(note.path, address);
      const to = path ? dir.note(path) : undefined;
      if (to) return noteTarget(to, safe(heading));
      return path ? fileTarget(path) : { to: "nowhere", title: href };
    },
    picture(src): Picture {
      const path = resolveLink(note.path, src);
      return path ? { from: "vault", path } : { from: "nowhere" };
    },
    cite,
  };
}

function safe(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
