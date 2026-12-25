// Text in the order people expect: "Item 2" before "Item 10", capitals and
// accents aside, spaces and signs before digits, digits before letters. Each
// text becomes a key once and keys are compared as plain text, which is many
// times quicker than asking the browser about every pair. The core makes the
// same order (`natural.rs`), so an agent reads the rows as a person sees them.

/** Signs in the order they sort, all of them before the digits. */
const SIGNS = "_-–—,;:!¡?¿.…·'‘’\"“”«»()[]{}§@*/\\&#%†•`^°©®+÷×<=>|~←→✓¤¢$£¥€";

/** Letters that are not a plain letter with a mark, as they sort. */
const LETTERS: Record<string, string> = { æ: "ae", œ: "oe", ß: "ss", ø: "o", đ: "d", ð: "d", ħ: "h", ł: "l", ŀ: "l", ĳ: "ij", ı: "ı" };

const PLAIN = /^[a-z0-9 ]*$/;
const MARKS = /[\u0300-\u036f]/g;
/** A sign sorts after a space and before a digit, then by its place. */
const sign = (place: number) => `!${String.fromCharCode(0x100 + place)}`;
/** A whole number: how long it is without leading zeros, then its digits. */
const number = (digits: string) => {
  const plain = digits.replace(/^0+/, "");
  return String(plain.length).padStart(3, "0") + plain;
};

/** `text` as a key: two keys compared with `<` give the order of the texts. */
export function naturalKey(text: string): string {
  const lower = text.toLowerCase();
  if (PLAIN.test(lower)) return /\d/.test(lower) ? lower.replace(/\d+/g, number) : lower;
  let out = "";
  for (const part of lower.normalize("NFD").replace(MARKS, "").match(/\d+|[^\d]/gu) ?? []) {
    if (/^\d/.test(part)) out += number(part);
    else if (/\s/u.test(part)) out += " ";
    else if (/[\p{L}\p{N}]/u.test(part)) out += LETTERS[part] ?? part;
    else if (!/\p{Cc}/u.test(part)) {
      const at = SIGNS.indexOf(part);
      out += sign(at >= 0 ? at : Math.min(SIGNS.length + part.codePointAt(0)!, 0xfe00));
    }
  }
  return out;
}
