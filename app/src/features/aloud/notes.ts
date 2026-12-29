// What a slide's speaker notes say when they are read aloud. Notes are a
// little Markdown; its marks and the places of the clicks are not said.

import { sentencesIn, spoken } from "./sentence-split";

const plain = (line: string): string =>
  line
    .replace(/\\?\[click\\?\]/gi, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1")
    .replace(/(\*\*|__|~~|==|`+)(.+?)\1/g, "$2")
    .replace(/(?<![\w*])([*_])(?=\S)(.+?)(?<=\S)\1(?![\w*])/g, "$2");

/** The sentences of a slide's notes, in order. */
export function sentencesOfNotes(markdown: string, lang: string): string[] {
  const out: string[] = [];
  let open: string[] = [];
  const say = (text: string) => void out.push(...sentencesIn(text, lang).map((s) => spoken(text.slice(s.from, s.to))));
  const close = () => {
    if (open.length > 0) say(open.join(" "));
    open = [];
  };
  let code = false;
  for (const row of markdown.replaceAll("\r\n", "\n").split("\n")) {
    if (/^\s*```/.test(row)) {
      close();
      if (!code) out.push("Code, skipped.");
      code = !code;
    } else if (code) continue;
    else if (row.trim() === "") close();
    else {
      // A heading and each point of a list stand alone; the lines of a paragraph go together.
      const alone = /^\s*(?:#{1,6}|[-*+]|\d+[.)])\s+/;
      if (alone.test(row)) {
        close();
        if (/^\s*#/.test(row)) say(plain(row.replace(alone, "")));
        else open.push(plain(row.replace(alone, "")));
      } else open.push(plain(row.replace(/^\s*>\s?/, "")));
    }
  }
  close();
  return out;
}
