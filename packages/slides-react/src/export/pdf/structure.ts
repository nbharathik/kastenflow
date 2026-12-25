// What a tagged PDF says of its text besides how it looks: this is a heading, that a list, this picture shows that. A screen reader
// reads the file by it, and it keeps the order of the words.

import { textString } from "./objects.ts";

export type TagType = "Document" | "Sect" | "H1" | "H2" | "H3" | "H4" | "H5" | "H6" | "P" | "BlockQuote" | "Code" | "Caption" | "Figure" | "Formula" | "L" | "LI" | "Lbl" | "LBody" | "Table" | "TR" | "TH" | "TD" | "Link" | "Note" | "Span" | "Div";

/** One thing in the document's structure. Its children are other tags, and pieces of what the pages paint. */
export class Tag {
  readonly kids: (Tag | { page: number; mark: number } | { page: number; annotation: number })[] = [];
  /** When the first of it was painted, itself or in a tag inside it. The kids are written in this order, which is the order of reading. */
  order = Infinity;
  /** Its number in the file, once it is being written. */
  id = 0;

  constructor(
    readonly type: TagType,
    readonly parent: Tag | null = null,
    /** What a picture shows, in words. */
    readonly alt = "",
  ) {
    parent?.kids.push(this);
  }

  /** Something of this tag is painted as the `n`th piece of the document. */
  painted(kid: { page: number; mark: number }, n: number): void {
    this.kids.push(Object.assign(kid, { order: n }));
    this.starts(n);
  }

  private starts(n: number): void {
    if (this.order <= n) return;
    this.order = n;
    this.parent?.starts(n);
  }

  /** A tag inside this one. */
  add(type: TagType, alt = ""): Tag {
    return new Tag(type, this, alt);
  }
}

/** A tag with nothing painted in it says nothing and is left out. */
export function hasContent(tag: Tag): boolean {
  return tag.kids.some((kid) => !(kid instanceof Tag) || hasContent(kid));
}

/** The text of a tag's object; `up` is its parent's number. */
export function tagObject(tag: Tag, up: number): string {
  const orderOf = (kid: Tag["kids"][number]) => ("order" in kid ? (kid.order as number) : Infinity);
  const sorted = [...tag.kids].sort((a, b) => (orderOf(a) === orderOf(b) ? 0 : orderOf(a) - orderOf(b)));
  const kids = sorted.flatMap((kid) => {
    if (kid instanceof Tag) return kid.id ? [`${kid.id} 0 R`] : [];
    if ("mark" in kid) return [`<< /Type /MCR /Pg ${kid.page} 0 R /MCID ${kid.mark} >>`];
    return [`<< /Type /OBJR /Pg ${kid.page} 0 R /Obj ${kid.annotation} 0 R >>`];
  });
  const scope = tag.type === "TH" ? " /A << /O /Table /Scope /Column >>" : "";
  return `<< /Type /StructElem /S /${tag.type} /P ${up} 0 R${tag.alt ? ` /Alt ${textString(tag.alt)}` : ""}${scope} /K [${kids.join(" ")}] >>`;
}
