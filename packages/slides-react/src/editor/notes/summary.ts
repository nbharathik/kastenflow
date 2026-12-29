// What the folded notes say on their one line, and about how long notes take to say.

import { STEADY_WPM, wordsIn } from "../../present/rehearsal-pace.ts";

/** More than one line can show, however wide the window. */
const LINE = 240;

/** Notes without their Markdown marks, all on one line. */
export function plainWords(markdown: string): string {
  return markdown
    .replace(/^\s*```.*$/gm, " ")
    .replace(/^\s*(?:[-*_]\s*){3,}$/gm, " ")
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1")
    .replace(/(\*\*|__|~~|==|`+)(?=\S)(.+?)(?<=\S)\1/g, "$2")
    .replace(/(?<![\w*])\*(?=[^\s*])([^*]*?)\*(?!\w)|(?<!\w)_(?=[^\s_])([^_]*?)_(?!\w)/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}

/** The first words of the notes, for the line they fold to; nothing when they hold no words. */
export const firstWords = (markdown: string): string => plainWords(markdown.slice(0, LINE * 4)).slice(0, LINE);

/** About how long the notes take to say ("About 40 sec to say"); nothing for no words. */
export function timeToSay(markdown: string): string {
  const words = wordsIn(plainWords(markdown));
  if (words === 0) return "";
  const seconds = Math.max(10, Math.round((words / STEADY_WPM) * 6) * 10);
  if (seconds < 60) return `About ${seconds} sec to say`;
  // To the half minute: nearer than that nobody speaks.
  return `About ${Math.max(1, Math.round(seconds / 30) / 2)} min to say`;
}
