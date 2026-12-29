// The file a capture becomes. The README beside this package describes it for
// whoever takes these files in; the two must say the same.

import { dayOf, isDay, localStamp } from "../core/dates";
import { siteOf, webAddress } from "../render/index";
import { splitCapture } from "./title";

export interface NewCapture {
  id: string;
  /** Where the file goes in the vault. */
  path: string;
  /** The file, complete. */
  text: string;
  /** The day of the journal it is meant for, or "" for the inbox. */
  day: string;
  /** When it was written, in milliseconds. */
  created: number;
  /** The words as they were typed, to give back should GitHub not take the file. */
  typed: string;
}

const FOLDER = "inbox/web";
const SIGNS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A new id as the desktop app makes them (a ULID): the moment, then chance. */
export function newId(now: number, random: Uint8Array = crypto.getRandomValues(new Uint8Array(16))): string {
  let time = "";
  for (let i = 0, left = now; i < 10; i++, left = Math.floor(left / 32)) time = SIGNS[left % 32]! + time;
  return time + [...random.slice(0, 16)].map((byte) => SIGNS[byte % 32]!).join("");
}

/** Makes the file for `text`: a card for the inbox, or a line for the journal of `day`. */
export function makeCapture(text: string, options: { day?: string; now?: Date; id?: string } = {}): NewCapture {
  const now = options.now ?? new Date();
  const id = options.id ?? newId(now.getTime());
  const day = options.day && isDay(options.day) ? options.day : "";
  const stamp = localStamp(now);
  const { title, body } = splitCapture(text);
  const url = onlyAddress(text);
  const lines = [
    "---",
    `id: ${id}`,
    `title: ${yamlText(title)}`,
    "type: card",
    `created: ${stamp}`,
    `updated: ${stamp}`,
    "capture: web",
    ...(day ? [`journal: ${day}`] : []),
    ...(url ? [`url: ${yamlText(url)}`, "tags: [capture]", "props:", `  url: ${yamlText(url)}`, `  site: ${yamlText(siteOf(url))}`, `  captured: ${dayOf(now)}`, "  via: web"] : []),
    "---",
  ];
  // A journal line is kept whole, so that it can be put into the day's page as it is.
  const kept = day ? `${text.replace(/\r\n?/g, "\n").replace(/^\s*\n/, "").trimEnd()}\n` : body;
  const time = stamp.slice(11, 19).replace(/:/g, "");
  return { id, path: `${FOLDER}/${dayOf(now)}-${time}-${id}.md`, text: `${lines.join("\n")}\n${kept}`, day, created: now.getTime(), typed: text };
}

/** The web address of a kept link: the only one in the text, alone on its line. */
function onlyAddress(text: string): string {
  const all = text.match(/https?:\/\/\S+/g) ?? [];
  if (all.length !== 1) return "";
  const line = text.split(/\r\n?|\n/).find((l) => l.trim() === all[0]);
  return line ? (webAddress(all[0]!) ?? "") : "";
}

/** A text as a YAML value on one line: plain where that is safe, else in double quotes. */
export function yamlText(text: string): string {
  const plain = /^[\p{L}\p{N}(][^\n\r\t]*$/u.test(text) && !/: |:$| #|\s$|["\\]/.test(text) && !/^(?:true|false|null|yes|no|on|off|y|n|[-+.\d][-+.:\d_exobETZ]*)$/i.test(text) && !/^\d{4}-/.test(text);
  return plain ? text : JSON.stringify(text);
}

/** What was shared from another app, as the text to keep: its title, its words and its link, each once. */
export function sharedText(shared: { title?: string; text?: string; url?: string }): string {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const part of [shared.title, shared.text, shared.url]) {
    if (!part?.trim()) continue;
    // Android puts a page's link at the end of the words; on a line of its own it is kept as a link.
    for (const line of part.trim().replace(/^(.*\S)[ \t]+(https?:\/\/\S+)$/m, "$1\n$2").split(/\r\n?|\n/)) {
      if (line.trim() && seen.has(line.trim())) continue;
      seen.add(line.trim());
      lines.push(line);
    }
  }
  return lines.join("\n").trim();
}
