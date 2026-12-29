// The end of an answer that is still being written: a link or a mark that has
// begun and not ended waits until it is whole, so its address and its
// asterisks never flash by as text. Only the last line is looked at.

/** Longer than this it is no link on its way, but words with a bracket in them. */
const WAITS = 240;

/** A link not closed yet, or one just closed that an address may follow. */
const LINK = /!?\[(?:\[[^\]\n]*\]?|[^[\]\n]*(?:\](?:\([^)\n]*)?)?)$/;
/** A few bold words or a bit of code without their end. */
const OPEN = /(^|[\s(])(?:(?:\*\*|__)[^*_\n]{0,60}[*_]?|`[^`\n]{0,60})$/;
/** A heading or a list with nothing in it, or a mark nothing follows. */
const MARKS = /(^|\s)(?:#{1,6}|[-+]|`{1,2}|[*_~]+)$/;

/** `text` without what is only half there at its end. */
export function wholeText(text: string): string {
  const start = text.lastIndexOf("\n") + 1;
  const line = text.slice(start);
  if (!/[[*_~`#+-]/.test(line)) return text;
  // Inside a code block every sign is itself.
  if ((text.match(/^\s*(?:```|~~~)/gm)?.length ?? 0) % 2 === 1) return text;
  const link = LINK.exec(line);
  const whole = link && line.length - link.index <= WAITS ? line.slice(0, link.index) : line;
  return text.slice(0, start) + whole.replace(OPEN, "$1").replace(MARKS, "$1");
}
