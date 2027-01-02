// The title a program gives its terminal, made fit to be read in a list: no
// spinner before it, no path of the shell itself, and not too long.

/** The most letters of it. */
const MOST = 80;

/** What Windows puts before what runs in a shell: the shell's own file, "C:\…\cmd.exe - ". */
const OWN_FILE = /^(?:administrator:\s*)?[^\s].*?\\[\w.-]+\.exe(?:\s+-\s+|$)/i;
/** The name of a shell says nothing that the list does not. */
const SHELL = /^(?:administrator:\s*)?(?:windows powershell|powershell|pwsh|command prompt|bash|zsh|fish|sh)$/i;

/** What a program says it is at; null where that is no more than its `name`. */
export function saidTitle(raw: string, name: string): string | null {
  const text = raw
    // Control characters and those that turn the direction of a line.
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}]+/gu, " ")
    .replace(OWN_FILE, "")
    // A spinner or a mark before the words, which changes all the time.
    .replace(/^[^\p{L}\p{N}~/"'([]+/u, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text || text.toLowerCase() === name.toLowerCase() || SHELL.test(text)) return null;
  return text.length > MOST ? `${text.slice(0, MOST - 1).trimEnd()}…` : text;
}

/** Whether a shell waits for the next line, by the text of the line its cursor is on. Windows does not say what runs in a shell. */
export const atPrompt = (line: string): boolean => /^(?:\([^)]*\)\s*)?(?:PS )?[A-Za-z]:\\[^>]*>/.test(line) || /(?:^|[\sA-Za-z_~\])/\\:-])[$#%>❯➜λ»]\s?$/u.test(line);
