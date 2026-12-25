// The parts of the package round the text: what is in it, what points at what, the settings, the foot of a page, and the file's own facts.

import type { Paper } from "../types";
import { eastAsianFont, wordLanguage } from "./language";
import { el, esc, HEAD, NS, textPart, val } from "./xml";

const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const OFFICE = NS.r;

/** What one part points at: other parts of the package, and addresses on the web. */
export class Links {
  private readonly ids = new Map<string, string>();
  private readonly lines: string[] = [];

  /** The id of a link to `target`; the same target twice is one link. */
  add(kind: string, target: string, outside = false): string {
    const key = `${kind} ${target}`;
    let id = this.ids.get(key);
    if (!id) {
      id = `rId${this.lines.length + 1}`;
      this.ids.set(key, id);
      this.lines.push(el("Relationship", { Id: id, Type: /^https?:/.test(kind) ? kind : `${OFFICE}/${kind}`, Target: target, TargetMode: outside ? "External" : null }));
    }
    return id;
  }

  get empty(): boolean {
    return this.lines.length === 0;
  }

  xml(): string {
    return HEAD + el("Relationships", { xmlns: `${PACKAGE}/relationships` }, this.lines.join(""));
  }
}

const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml";
const KINDS: Record<string, string> = {
  "word/document.xml": `${WORD}.document.main+xml`,
  "word/styles.xml": `${WORD}.styles+xml`,
  "word/numbering.xml": `${WORD}.numbering+xml`,
  "word/settings.xml": `${WORD}.settings+xml`,
  "word/footnotes.xml": `${WORD}.footnotes+xml`,
  "word/comments.xml": `${WORD}.comments+xml`,
  "word/footer1.xml": `${WORD}.footer+xml`,
  "docProps/core.xml": "application/vnd.openxmlformats-package.core-properties+xml",
  "docProps/app.xml": "application/vnd.openxmlformats-officedocument.extended-properties+xml",
};
const PICTURES: Record<string, string> = { png: "image/png", jpeg: "image/jpeg", gif: "image/gif", svg: "image/svg+xml" };

export function contentTypes(names: readonly string[]): string {
  const endings = Object.entries(PICTURES).filter(([ending]) => names.some((name) => name.endsWith(`.${ending}`)));
  const defaults = [["rels", "application/vnd.openxmlformats-package.relationships+xml"], ["xml", "application/xml"], ...endings].map(([Extension, ContentType]) => el("Default", { Extension, ContentType }));
  const own = names.filter((name) => KINDS[name]).map((name) => el("Override", { PartName: `/${name}`, ContentType: KINDS[name] }));
  return HEAD + el("Types", { xmlns: `${PACKAGE}/content-types` }, defaults.join("") + own.join(""));
}

export function packageLinks(): string {
  const links = new Links();
  links.add("officeDocument", "word/document.xml");
  links.add(`${PACKAGE}/relationships/metadata/core-properties`, "docProps/core.xml");
  links.add("extended-properties", "docProps/app.xml");
  return links.xml();
}

export function coreFacts(title: string, lang: string | null, now: Date): string {
  const names = { "xmlns:cp": `${PACKAGE}/metadata/core-properties`, "xmlns:dc": "http://purl.org/dc/elements/1.1/", "xmlns:dcterms": "http://purl.org/dc/terms/", "xmlns:xsi": "http://www.w3.org/2001/XMLSchema-instance" };
  const time = `${now.toISOString().slice(0, 19)}Z`;
  const stamp = (name: string) => el(name, { "xsi:type": "dcterms:W3CDTF" }, time);
  return HEAD + el("cp:coreProperties", names, el("dc:title", null, esc(title)) + (lang ? el("dc:language", null, esc(lang)) : "") + stamp("dcterms:created") + stamp("dcterms:modified"));
}

export const appFacts = (): string => HEAD + el("Properties", { xmlns: "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" }, el("Application", null, "KastenFlow"));

export function settings(lang: string | null): string {
  const separators = el("w:footnotePr", null, el("w:footnote", { "w:id": -1 }) + el("w:footnote", { "w:id": 0 }));
  // Without this Word opens the file as one of 2007, with older layout and none of the newer controls.
  const compat = el("w:compat", null, el("w:compatSetting", { "w:name": "compatibilityMode", "w:uri": "http://schemas.microsoft.com/office/word", "w:val": 15 }));
  const math = el("m:mathPr", null, val("m:mathFont", "Cambria Math") + val("m:defJc", "centerGroup"));
  const language = wordLanguage(lang);
  return textPart("w:settings", val("w:defaultTabStop", 720) + val("w:characterSpacingControl", "doNotCompress") + separators + compat + math + (language ? el("w:themeFontLang", language) : ""));
}

export function footer(): string {
  const number = el("w:fldSimple", { "w:instr": " PAGE " }, el("w:r", null, "<w:t>1</w:t>"));
  return textPart("w:ftr", el("w:p", null, el("w:pPr", null, val("w:pStyle", "Footer")) + number));
}

export interface Sheet {
  /** All in twentieths of a point, as Word counts. */
  width: number;
  height: number;
  margin: number;
}

export const sheetOf = (paper: Paper): Sheet => ({ ...(paper === "letter" ? { width: 12240, height: 15840 } : { width: 11906, height: 16838 }), margin: 1440 });

export function section(sheet: Sheet, footerId: string): string {
  const side = sheet.margin;
  const margins = { "w:top": side, "w:right": side, "w:bottom": side, "w:left": side, "w:header": 720, "w:footer": 720, "w:gutter": 0 };
  return el("w:sectPr", null, el("w:footerReference", { "w:type": "default", "r:id": footerId }) + el("w:pgSz", { "w:w": sheet.width, "w:h": sheet.height }) + el("w:pgMar", margins));
}

/** The fonts of the text: ones every computer with Word has, and the nearest there is elsewhere. */
export const textFonts = (lang: string | null): Record<string, string> => ({ "w:ascii": "Calibri", "w:hAnsi": "Calibri", "w:eastAsia": eastAsianFont(lang), "w:cs": "Calibri" });
