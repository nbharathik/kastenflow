// XML written as text. Every word of a page and every attribute goes through `esc`, and nowhere else.

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

/** What XML 1.0 has no place for: control characters, halves of a surrogate pair, and two code points that are no characters. */
// eslint-disable-next-line no-control-regex -- they are what is taken out
const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|\p{Cs}/gu;

/** `text` for the inside of an element or an attribute. Word refuses a whole file for one forbidden character. */
export const esc = (text: string): string => text.replace(FORBIDDEN, "").replace(/[&<>"]/g, (c) => ENTITIES[c]!);

export type Attributes = Record<string, string | number | null | undefined>;

/** An element with its attributes (one that is null is left out) and its inside, which is XML already. */
export function el(name: string, attributes: Attributes | null = null, inside = ""): string {
  let head = name;
  if (attributes) for (const [key, value] of Object.entries(attributes)) if (value !== null && value !== undefined) head += ` ${key}="${esc(String(value))}"`;
  return inside ? `<${head}>${inside}</${name}>` : `<${head}/>`;
}

/** The shape most of Word's settings have: `<w:jc w:val="center"/>`. */
export const val = (name: string, value: string | number): string => el(name, { [`${name.slice(0, name.indexOf(":"))}:val`]: value });

export const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

export const NS = {
  w: "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  m: "http://schemas.openxmlformats.org/officeDocument/2006/math",
  wp: "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
  a: "http://schemas.openxmlformats.org/drawingml/2006/main",
  pic: "http://schemas.openxmlformats.org/drawingml/2006/picture",
  mc: "http://schemas.openxmlformats.org/markup-compatibility/2006",
  w14: "http://schemas.microsoft.com/office/word/2010/wordml",
} as const;

/** The root of a part that holds text: every name such text can use, and the newer ones marked as fine to skip. */
export function textPart(root: string, inside: string): string {
  const names = Object.fromEntries(Object.entries(NS).map(([prefix, uri]) => [`xmlns:${prefix}`, uri]));
  return HEAD + el(root, { ...names, "mc:Ignorable": "w14" }, inside);
}
