// A line's words as Markdown spells them: `[[Plan]]`, `**bold**`, `$x^2$`. For
// a line that becomes code or a formula, which hold characters only, so nothing in it
// is lost.

import type { Fragment, Mark, Node } from "@milkdown/kit/prose/model";

const HTML: Record<string, (mark: Mark) => [string, string]> = {
  underline: () => ["<u>", "</u>"],
  text_color: (mark) => [`<span style="color: ${String(mark.attrs.color)}">`, "</span>"],
  bg_color: (mark) => [`<span style="background-color: ${String(mark.attrs.color)}">`, "</span>"],
};

/** What stands around text with `mark`. */
function around(mark: Mark): [string, string] {
  switch (mark.type.name) {
    case "strong":
      return ["**", "**"];
    case "emphasis":
      return ["*", "*"];
    case "strike_through":
      return ["~~", "~~"];
    case "highlight":
      return ["==", "=="];
    case "inlineCode":
      return ["`", "`"];
    case "link":
      return ["[", `](${String(mark.attrs.href)}${mark.attrs.title ? ` "${String(mark.attrs.title)}"` : ""})`];
    default:
      return HTML[mark.type.name]?.(mark) ?? ["", ""];
  }
}

function leafText(node: Node): string {
  switch (node.type.name) {
    case "wiki_link":
      return `${node.attrs.embed ? "!" : ""}[[${String(node.attrs.value)}]]`;
    case "math_inline": {
      const dollars = "$".repeat(Number(node.attrs.dollars) || 1);
      return `${dollars}${String(node.attrs.value)}${dollars}`;
    }
    case "hardbreak":
      return "\n";
    case "image":
      return `![${String(node.attrs.alt ?? "")}](${String(node.attrs.src)})`;
    case "html":
      return String(node.attrs.value ?? "");
    case "footnote_reference":
      return `[^${String(node.attrs.label)}]`;
    default:
      return node.type.spec.leafText?.(node) ?? "";
  }
}

/** The words of `content`, their formatting and links written out. For a block of `tex`, the formulas in it are bare TeX. */
export function sourceText(content: Fragment, tex = false): string {
  let out = "";
  let open: Mark[] = [];
  const closeTo = (kept: number) => {
    for (const mark of open.slice(kept).reverse()) out += around(mark)[1];
    open = open.slice(0, kept);
  };
  content.forEach((node) => {
    // Marks are sorted by the schema, code innermost, so what stays open is the part both have in common.
    const marks = [...node.marks].sort((a, b) => Number(a.type.name === "inlineCode") - Number(b.type.name === "inlineCode"));
    let same = 0;
    while (same < open.length && same < marks.length && open[same]!.eq(marks[same]!)) same++;
    closeTo(same);
    for (const mark of marks.slice(same)) out += around(mark)[0];
    open = marks;
    out += node.isText ? node.text! : tex && node.type.name === "math_inline" ? String(node.attrs.value) : leafText(node);
  });
  closeTo(0);
  return out;
}
