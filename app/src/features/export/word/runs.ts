// A line's words as Word's runs: each with its look, inside a link where it has one, and with the ends of the comments that stand on it.

import type { Inline, Target } from "@kastenflow/web-viewer/render";

import { CODE, HIGHLIGHT, LINK, MUTED, TEXT } from "./colors";
import { markEnd, markStart, type Mark } from "./comments";
import { hasRight } from "./language";
import type { Media } from "./media";
import type { Links } from "./parts";
import { wordsOf } from "./text";
import { el, esc, val } from "./xml";

/** How words look. Everything is absent for words as their paragraph has them. */
export interface Look {
  strong?: boolean;
  em?: boolean;
  del?: boolean;
  u?: boolean;
  code?: boolean;
  link?: boolean;
  sup?: boolean;
  muted?: boolean;
  color?: string;
  fill?: string;
  /** In points. */
  size?: number;
}

/** What the lines of a page need from the file they are written into. */
export interface Desk {
  /** What the part these words go into points at. */
  links: Links;
  media: Media;
  marks: ReadonlyMap<readonly Inline[], Mark[]>;
  /** Set where the page's language is not the file's. */
  lang: Record<string, string> | null;
  /** The bookmark in this file that a target is, or null when it is not in the export. */
  bookmark(target: Target): string | null;
  /** A formula as Word's own; null when Word has none like it. */
  math(tex: string, display: boolean): string | null;
  /** The mark of a footnote. */
  note(n: number): string;
}

/** The settings of a run, in the order Word's format asks for. */
export function lookOf(look: Look, lang: Record<string, string> | null, right = false): string {
  const inLink = look.link && !look.code;
  const color = look.color ?? (look.link ? (look.code ? LINK : undefined) : look.muted ? MUTED : undefined);
  const inside =
    (look.code ? val("w:rStyle", "InlineCode") : inLink ? val("w:rStyle", "Hyperlink") : "") +
    (look.strong ? "<w:b/><w:bCs/>" : "") +
    (look.em ? "<w:i/><w:iCs/>" : "") +
    (look.del ? "<w:strike/>" : "") +
    (color ? val("w:color", color) : "") +
    (look.size ? val("w:sz", Math.round(look.size * 2)) + val("w:szCs", Math.round(look.size * 2)) : "") +
    (look.u || (look.link && look.code) ? val("w:u", "single") : "") +
    (look.fill ? el("w:shd", { "w:val": "clear", "w:color": "auto", "w:fill": look.fill }) : "") +
    (look.sup ? val("w:vertAlign", "superscript") : "") +
    (right ? "<w:rtl/>" : "") +
    (lang ? el("w:lang", lang) : "");
  return inside ? el("w:rPr", null, inside) : "";
}

/** Plain text as one run; a tab and a new line in it are Word's own. */
export function run(text: string, look: Look = {}, lang: Record<string, string> | null = null): string {
  if (!text) return "";
  const inside = text
    .split(/(\r?\n|\t)/)
    .map((piece) => (piece === "\t" ? "<w:tab/>" : /^\r?\n$/.test(piece) ? "<w:br/>" : piece ? el("w:t", { "xml:space": "preserve" }, esc(piece)) : ""))
    .join("");
  return el("w:r", null, lookOf(look, lang, hasRight(text)) + inside);
}

/** An address Word can keep: it calls the whole file damaged for one it cannot read. Null leaves the words without a link. */
export function wordAddress(href: string): string | null {
  try {
    const url = new URL(href);
    // `|` and the like are allowed by browsers and not by Word.
    const address = url.href.replace(/[|\\^`{}<>"\s[\]]/g, (c) => encodeURIComponent(c)).replace(/%(?![0-9a-f]{2})/gi, "%25");
    return /^(?:https?|mailto|tel):$/.test(url.protocol) && address.length <= 2000 ? address : null;
  } catch {
    return null;
  }
}

/** `inside` as a link to `target`, or null when there is nowhere to go. */
export function linked(target: Target, inside: () => string, desk: Pick<Desk, "links" | "bookmark">, title?: string): string | null {
  const address = target.to === "web" ? wordAddress(target.href) : null;
  const name = target.to === "web" ? null : desk.bookmark(target);
  if (!address && !name) return null;
  // Word shows no more of a hint than this.
  const hint = title?.slice(0, 250) || null;
  return el("w:hyperlink", { "r:id": address ? desk.links.add("hyperlink", address, true) : null, "w:anchor": name, "w:tooltip": hint, "w:history": 1 }, inside());
}

/** The words of a line. `room` is how much space a picture among them has. */
export function runsOf(nodes: readonly Inline[], look: Look, desk: Desk, room: { width: number; height: number }): string {
  const marks = desk.marks.get(nodes) ?? [];
  const begun = new Set<number>();
  const ended = new Set<number>();
  let at = 0;

  /** The ends of comments that lie at this character. */
  const ends = (last = false): string => {
    let out = "";
    for (const mark of marks) {
      if (!ended.has(mark.id) && begun.has(mark.id) && (last || mark.to <= at)) {
        ended.add(mark.id);
        out += markEnd(mark.id);
      }
    }
    for (const mark of marks) {
      if (!begun.has(mark.id) && (last || mark.from <= at)) {
        begun.add(mark.id);
        out += markStart(mark.id);
      }
    }
    return out;
  };

  /** Text in pieces, cut where a comment begins or ends. */
  const pieces = (text: string, with_: Look): string => {
    if (marks.length === 0) return run(text, with_, desk.lang);
    const end = at + text.length;
    const begin = at;
    const cuts = [...new Set(marks.flatMap((m) => [m.from, m.to]).filter((cut) => cut > begin && cut < end))].sort((a, b) => a - b);
    let out = "";
    for (const cut of [...cuts, end]) {
      out += ends() + run(text.slice(at - begin, cut - begin), with_, desk.lang);
      at = cut;
    }
    return out;
  };

  const each = (list: readonly Inline[], as: Look): string => list.map((node) => write(node, as)).join("");

  function write(node: Inline, as: Look): string {
    switch (node.type) {
      case "text":
      case "raw":
      case "cite":
        return pieces(wordsOf(node), as);
      case "code":
        return pieces(node.text, { ...as, code: true });
      case "strong":
      case "em":
      case "del":
      case "u":
        return each(node.children, { ...as, [node.type]: true });
      case "color":
        return each(node.children, node.on === "text" ? { ...as, color: TEXT[node.color] } : { ...as, fill: HIGHLIGHT[node.color] });
      case "break":
        at += 1;
        return el("w:r", null, "<w:br/>");
      case "math":
        return ends() + (desk.math(node.tex, false) ?? run(node.tex, { ...as, code: true, color: CODE }, null));
      case "footnote":
        return desk.note(node.n);
      case "link": {
        // Word has no link inside a link.
        const inner = as.link ? null : linked(node.target, () => each(node.children, { ...as, link: true }), desk, node.title);
        return inner ?? each(node.children, as);
      }
      case "mention": {
        const inner = as.link ? null : linked(node.target, () => pieces(node.label, { ...as, link: true }), desk);
        return inner ?? pieces(node.label, as);
      }
      case "picture": {
        const { picture } = node;
        const drawn = picture.from === "vault" ? desk.media.drawing(picture.path, node.alt || node.title || "", 1, room, desk.links) : null;
        if (drawn) return ends() + drawn;
        const words = node.alt || node.title || "Picture";
        const away = picture.from === "web" && !as.link ? linked({ to: "web", href: picture.href }, () => run(words, { ...as, link: true }, desk.lang), desk) : null;
        return away ?? run(words, as, desk.lang);
      }
    }
  }

  const out = each(nodes, look);
  // A comment on an empty line, or up to its end; the second time closes what the first opened.
  return out + ends(true) + ends(true);
}
