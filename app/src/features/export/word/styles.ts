// The styles of the file: Word's own names (Title, Heading 1, List Paragraph, Quote, Caption), so its outline, its table of contents and
// a person's own template work on them, with the calm looks of the app's page.

import { CODE, CODE_WELL, INK, LINE, LINK, MUTED, WELL } from "./colors";
import { wordLanguage } from "./language";
import { textFonts } from "./parts";
import { el, textPart, val } from "./xml";

export const MONO = { "w:ascii": "Consolas", "w:hAnsi": "Consolas", "w:eastAsia": "Consolas", "w:cs": "Consolas" };

/** Space above and below, and the height of a line, all in twentieths of a point (a line of 240 is one line). */
const spacing = (before: number, after: number, line = 0): string => el("w:spacing", { "w:before": before, "w:after": after, "w:line": line || null, "w:lineRule": line ? "auto" : null });
/** Half points, for both kinds of script. */
const size = (points: number): string => val("w:sz", points * 2) + val("w:szCs", points * 2);
const BOLD = "<w:b/><w:bCs/>";
const color = (value: string): string => val("w:color", value);
const line = (name: string, value: string, width = 4, space = 0): string => el(name, { "w:val": "single", "w:sz": width, "w:space": space, "w:color": value });
const fill = (value: string): string => el("w:shd", { "w:val": "clear", "w:color": "auto", "w:fill": value });

interface Style {
  type?: "paragraph" | "character" | "table";
  based?: string | null;
  next?: string;
  /** Where Word lists it; one without a place is kept out of the short list. */
  rank?: number;
  paragraph?: string;
  run?: string;
  /** The rest of a table's style. */
  table?: string;
}

function style(id: string, name: string, { type = "paragraph", based = type === "paragraph" ? "Normal" : null, next, rank, paragraph = "", run = "", table = "" }: Style): string {
  const about = val("w:name", name) + (based ? val("w:basedOn", based) : "") + (next ? val("w:next", next) : "") + val("w:uiPriority", rank ?? 99) + (rank === undefined ? "" : "<w:qFormat/>");
  return el("w:style", { "w:type": type, "w:styleId": id }, about + (paragraph ? el("w:pPr", null, paragraph) : "") + (run ? el("w:rPr", null, run) : "") + table);
}

/** Headings in points: 24, 20 and 17 pixels beside text of 15 come to these beside text of 11 points. */
const HEADINGS: [size: number, before: number, after: number, look: string][] = [
  [18, 400, 100, INK],
  [15, 340, 80, INK],
  [13, 280, 60, INK],
  [11.5, 240, 60, INK],
  [11, 220, 40, INK],
  [11, 220, 40, MUTED],
];

export const TITLE_SIZE = 26;
/** Where the words of a contents line begin, a step for each level. */
const TOC_STEP = 280;

export function styles(lang: string | null, width: number): string {
  const language = wordLanguage(lang);
  const base = el("w:rPr", null, el("w:rFonts", textFonts(lang)) + color(INK) + size(11) + (language ? el("w:lang", language) : ""));
  const defaults = el("w:docDefaults", null, el("w:rPrDefault", null, base) + el("w:pPrDefault", null, el("w:pPr", null, spacing(0, 120, 288))));
  const headings = HEADINGS.map(([points, before, after, look], i) => style(`Heading${i + 1}`, `heading ${i + 1}`, { next: "Normal", rank: 9, paragraph: `<w:keepNext/><w:keepLines/>${spacing(before, after, 264)}${val("w:outlineLvl", i)}`, run: BOLD + color(look) + size(points) }));
  const contents = HEADINGS.map((_, i) => style(`TOC${i + 1}`, `toc ${i + 1}`, { next: "Normal", paragraph: el("w:tabs", null, el("w:tab", { "w:val": "right", "w:leader": "dot", "w:pos": width })) + spacing(i === 0 ? 80 : 0, 40) + el("w:ind", { "w:left": i * TOC_STEP }) }));
  const sides = ["w:top", "w:left", "w:bottom", "w:right"].map((side) => line(side, WELL, 4, 6)).join("");
  const grid = ["w:top", "w:left", "w:bottom", "w:right", "w:insideH", "w:insideV"].map((side) => line(side, LINE)).join("");
  const cells = (y: number, x: number) => el("w:tblCellMar", null, [["w:top", y], ["w:left", x], ["w:bottom", y], ["w:right", x]].map(([side, w]) => el(String(side), { "w:w": w, "w:type": "dxa" })).join(""));
  return textPart(
    "w:styles",
    [
      defaults,
      el("w:style", { "w:type": "paragraph", "w:default": 1, "w:styleId": "Normal" }, `${val("w:name", "Normal")}<w:qFormat/>`),
      el("w:style", { "w:type": "character", "w:default": 1, "w:styleId": "DefaultParagraphFont" }, `${val("w:name", "Default Paragraph Font")}${val("w:uiPriority", 1)}<w:semiHidden/><w:unhideWhenUsed/>`),
      el("w:style", { "w:type": "table", "w:default": 1, "w:styleId": "TableNormal" }, `${val("w:name", "Normal Table")}${val("w:uiPriority", 99)}<w:semiHidden/><w:unhideWhenUsed/>${el("w:tblPr", null, el("w:tblInd", { "w:w": 0, "w:type": "dxa" }) + cells(0, 108))}`),
      el("w:style", { "w:type": "numbering", "w:default": 1, "w:styleId": "NoList" }, `${val("w:name", "No List")}${val("w:uiPriority", 99)}<w:semiHidden/><w:unhideWhenUsed/>`),
      style("Title", "Title", { next: "Normal", rank: 10, paragraph: `<w:keepNext/>${spacing(0, 240, 252)}`, run: BOLD + size(TITLE_SIZE) }),
      ...headings,
      style("ListParagraph", "List Paragraph", { rank: 34, paragraph: spacing(0, 60) }),
      style("Quote", "Quote", { rank: 29, paragraph: el("w:pBdr", null, line("w:left", INK, 18, 10)) + el("w:ind", { "w:left": 240 }) }),
      style("Code", "Code", { rank: 30, paragraph: el("w:pBdr", null, sides) + fill(WELL) + '<w:suppressAutoHyphens/>' + spacing(120, 200, 252) + el("w:ind", { "w:left": 140, "w:right": 140 }), run: el("w:rFonts", MONO) + "<w:noProof/>" + size(9.5) }),
      style("Caption", "caption", { rank: 35, paragraph: spacing(0, 200), run: color(MUTED) + size(9.5) }),
      style("Figure", "Figure", { next: "Normal", rank: 36, paragraph: spacing(100, 80, 240) }),
      style("Divider", "Divider", { next: "Normal", paragraph: el("w:pBdr", null, line("w:bottom", LINE, 6, 1)) + spacing(120, 240, 240), run: size(4) }),
      style("Gap", "Gap", { next: "Normal", paragraph: el("w:spacing", { "w:before": 0, "w:after": 0, "w:line": 160, "w:lineRule": "exact" }), run: size(4) }),
      style("TableText", "Table Text", { rank: 37, paragraph: spacing(0, 0, 264), run: size(10.5) }),
      style("TableCell", "Table Cell Text", { paragraph: spacing(0, 60) }),
      style("Facts", "Facts", { paragraph: spacing(0, 0, 264), run: color(MUTED) + size(9.5) }),
      style("TOCHeading", "TOC Heading", { next: "Normal", rank: 39, paragraph: `<w:keepNext/>${spacing(240, 100)}`, run: BOLD + size(13) }),
      ...contents,
      style("FootnoteText", "footnote text", { paragraph: spacing(0, 40, 252), run: size(9.5) }),
      style("Footer", "footer", { paragraph: spacing(0, 0, 240) + val("w:jc", "center"), run: color(MUTED) + size(9) }),
      style("CommentText", "annotation text", { paragraph: spacing(0, 0, 240), run: size(10) }),
      style("Hyperlink", "Hyperlink", { type: "character", run: color(LINK) + val("w:u", "single") }),
      style("InlineCode", "Inline Code", { type: "character", rank: 31, run: el("w:rFonts", MONO) + "<w:noProof/>" + color(CODE) + size(9.5) + fill(CODE_WELL) }),
      style("FootnoteReference", "footnote reference", { type: "character", run: val("w:vertAlign", "superscript") }),
      style("CommentReference", "annotation reference", { type: "character", run: size(8) }),
      style("PageTable", "Page Table", {
        type: "table",
        based: "TableNormal",
        table: el("w:tblPr", null, el("w:tblBorders", null, grid) + cells(60, 110)) + el("w:tblStylePr", { "w:type": "firstRow" }, el("w:rPr", null, BOLD) + el("w:tcPr", null, fill(WELL))),
      }),
    ].join(""),
  );
}
