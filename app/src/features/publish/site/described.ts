// What a person said about a picture, never what its file is called: a file's
// name says things that nobody meant to put on the web ("Scan of Sam").

const nameOf = (path: string) => (path.split("/").pop() ?? path).toLowerCase();

/** Letters and digits only, as a file's name keeps them when it comes into the vault. */
const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** A file's name is cut when it comes into the vault; one shorter than this was not. */
const CUT_FROM = 40;
/** The end of a picture's file name, whatever stands before it. */
const A_FILE = /\.(?:png|jpe?g|jfif|gif|webp|avif|svg|bmp|heic|heif|tiff?|emf|wmf)$/i;

/** Words that stand under a picture, where they are seen: all but the name of its file and the size the editor keeps there. */
export function caption(words: string, path: string): string {
  const said = words.trim();
  const name = nameOf(path);
  const isName = [name, name.replace(/\.[^.]+$/, ""), name.replace(/(?:\.[^.]+){1,2}$/, "")].includes(said.toLowerCase());
  return isName || /^\d+(?:\.\d+)?(?:x\d+)?$/.test(said) || A_FILE.test(said) ? "" : said;
}

/** The description that is not seen, so a file's name in it would go out unnoticed: also the name the file had before it came into the vault ("Scan of Sam" for `scan-of-sam-2.png`). */
export function described(alt: string, path: string): string {
  const words = caption(alt, path);
  const stem = nameOf(path).replace(/(?:\.drawio)?\.[^.]+$/, "");
  const said = letters(words);
  const names = [letters(stem), letters(stem.replace(/-\d+$/, ""))].filter(Boolean);
  return names.some((name) => said === name || (name.length >= CUT_FROM && said.startsWith(name))) ? "" : words;
}
