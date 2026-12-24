// Holding the window's copy of a thread under the size the backend takes. It
// counts the bytes of the copy as JSON in UTF-8, so a chat in Greek or Japanese
// is at the limit with half or a third of the characters. What is missed least
// goes first: earlier versions, then what tool calls were given, then the
// oldest messages. The newest question and its answer are always kept, cut when
// they are too long on their own. The window itself keeps all of it.

import { savedOf, type SavedThread } from "./saved-thread";
import type { Message, Part, Thread } from "./thread";

/** The most a copy may be: `chat_save_ui` refuses more than 5 MB. */
export const SAVE_LIMIT = 5 * 1024 * 1024 - 64 * 1024;

/** What stands where a text was cut. */
const CUT = "\n\n(This was too long to keep whole: the rest is not here.)";

const utf8 = new TextEncoder();
const bytesOf = (json: string) => utf8.encode(json).length;
const size = (value: unknown) => bytesOf(JSON.stringify(value));
/** No character takes more than three bytes for each of its places in the string, so a short text need not be counted. */
const fits = (json: string) => json.length * 3 <= SAVE_LIMIT || bytesOf(json) <= SAVE_LIMIT;

/** Half of a character that was cut in two (an emoji) is not text the backend can read, and the whole copy would be refused:
 * a mark takes its place. As JSON such a half is written `\ud83d`; a whole character never is. */
function mended(saved: SavedThread, json: string): SavedThread {
  if (!json.includes("\\ud")) return saved;
  // Each backslash is read with what follows it, so words that only look like one stay as they are.
  const next = json.replace(/\\(?:u(d[89a-f][0-9a-f]{2})|[^])/g, (found, half: string | undefined) => (half ? "\ufffd" : found));
  return next === json ? saved : (JSON.parse(next) as SavedThread);
}

const withoutInputs = (messages: Message[]): Message[] =>
  messages.map((m) => (m.role === "assistant" ? { ...m, parts: m.parts.map((p): Part => (p.kind === "tool" && p.call.input !== null ? { ...p, call: { ...p.call, input: null } } : p)) } : m));

/** The longest text in `messages`, and `messages` with another in its place. */
function longestText(messages: Message[]): { text: string; put(text: string): Message[] } {
  let best = { text: "", put: (_text: string): Message[] => messages };
  messages.forEach((m, at) => {
    const put = (next: Message) => messages.map((was, i) => (i === at ? next : was));
    if (m.role === "user") {
      if (m.text.length > best.text.length) best = { text: m.text, put: (text) => put({ ...m, text }) };
      return;
    }
    m.parts.forEach((part, p) => {
      if ((part.kind !== "text" && part.kind !== "steer") || part.text.length <= best.text.length) return;
      best = { text: part.text, put: (text) => put({ ...m, parts: m.parts.map((was, i) => (i === p ? { ...part, text } : was)) }) };
    });
  });
  return best;
}

/** `messages` held to `room` bytes: the longest text is cut, then the next longest, until they fit. */
function shortened(messages: Message[], room: number): Message[] {
  let next = messages;
  for (let now = size(next); now > room; now = size(next)) {
    const { text, put } = longestText(next);
    if (text.length <= CUT.length) break;
    const share = Math.max(0, 1 - (now - room) / size(text));
    next = put(text.slice(0, Math.max(0, Math.floor(text.length * share * 0.98) - CUT.length)) + CUT);
  }
  return next;
}

/** `savedOf(thread)`, held under the limit and readable by the backend. */
export function blobOf(thread: Thread): SavedThread {
  const whole = savedOf(thread);
  const json = JSON.stringify(whole);
  if (fits(json)) return mended(whole, json);
  // The older versions go first: the conversation on screen matters more.
  const { forks: _forks, ...rest } = whole;
  let saved: SavedThread = rest;
  if (whole.forks) {
    const without = JSON.stringify(saved);
    if (fits(without)) return mended(saved, without);
  }
  const messages = withoutInputs(saved.messages);
  const sizes = messages.map(size);
  const around = size({ ...saved, messages: [] });
  let total = around + sizes.reduce((a, b) => a + b + 1, 0);
  let from = 0;
  // The oldest go in pairs (a question and its answer), and the newest pair is always kept.
  while (total > SAVE_LIMIT && from + 2 < messages.length) {
    total -= (sizes[from] ?? 0) + (sizes[from + 1] ?? 0) + 2;
    from += 2;
  }
  const kept = messages.slice(from);
  saved = { ...saved, messages: total > SAVE_LIMIT ? shortened(kept, SAVE_LIMIT - around) : kept };
  return mended(saved, JSON.stringify(saved));
}
