// The keys of a talk: what each one does in the show, in the exported web page and in the presenter's window, and the words the lists
// of keys say it in. One table, so that a key does the same in whichever window is in front, and so does a clicker, which only types
// keys. A key is known by its character and not by its place, because "?" and "." are on other keys from one keyboard to the next.
// It has no imports: the exported page pastes this file in.

/** What each key does, by the browser's name for it (`event.key`) in small letters. A figure is not here: it stands for itself. */
const ACTIONS = new Map([
  ["arrowright", "next"],
  [" ", "next"],
  ["pagedown", "next"],
  ["n", "next"],
  ["arrowleft", "back"],
  ["pageup", "back"],
  ["arrowdown", "down"],
  ["arrowup", "up"],
  ["home", "first"],
  ["end", "last"],
  ["enter", "go"],
  ["o", "overview"],
  ["g", "overview"],
  // The black-screen button of most clickers types a full stop; some type one of the others.
  ["b", "black"],
  [".", "black"],
  ["/", "black"],
  [":", "black"],
  [";", "black"],
  ["v", "black"],
  ["w", "white"],
  [",", "white"],
  ["l", "laser"],
  ["p", "pen"],
  ["h", "highlighter"],
  ["e", "erase"],
  ["f", "fullscreen"],
  ["?", "keys"],
  ["f1", "keys"],
  ["s", "presenter"],
  ["escape", "leave"],
  ["t", "timer"],
  ["r", "restart"],
  ["a", "auto"],
  ["z", "magnify"],
  ["m", "notes"],
  ["q", "question"],
  ["d", "scroll"],
  ["+", "larger"],
  ["=", "larger"],
  ["-", "smaller"],
]);

/** The actions that take the talk to another step or slide. */
const MOVES = new Set(["next", "back", "down", "up", "first", "last"]);

/** What still does its own work under a black or a white screen: the two screens themselves, the window, and a question that is kept. */
const STAYS = new Set(["black", "white", "fullscreen", "presenter", "question", "reload"]);

/** What more the presenter's window keeps for itself there: its tools, its notes and its clock, which the audience does not see. */
const OWN = new Set(["laser", "pen", "highlighter", "erase", "keys", "timer", "restart", "again", "scroll", "larger", "smaller"]);

/** The keys of the pen, where the window can draw on the slide. */
const INK = new Set(["pen", "highlighter", "erase"]);

/**
 * The name of a key for the table: its character, or what it is called. A letter of another alphabet counts as the Latin letter on the
 * same key, so that B is a black screen on a Russian or a Greek keyboard too. On a French keyboard the figures need Shift, and their
 * keys mean them without it.
 */
function nameOf(event) {
  const key = String(event.key ?? "").toLowerCase();
  if (ACTIONS.has(key) || /^[0-9]$/.test(key)) return key;
  const code = String(event.code ?? "");
  const figure = /^Digit([0-9])$/.exec(code);
  if (figure && !event.shiftKey) return figure[1];
  // A plain letter or sign of an ordinary keyboard is what it says, wherever it is.
  if (/^[!-~]$/.test(key)) return key;
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return letter[1].toLowerCase();
  if (code === "Period") return ".";
  if (code === "Comma") return ",";
  if (code === "Slash") return event.shiftKey ? "?" : "/";
  return key;
}

/**
 * What a key press asks of the talk: an action, a figure ("0" to "9") for a slide's number, `reload` for the keys that would load the
 * page again, or null when the key is not the talk's.
 *
 * @param {KeyboardEvent} event the press (its key, its place and the keys held with it)
 * @param {boolean} [pen] the window can draw on the slide; where it cannot, P goes back a slide
 */
export function actionOf(event, pen = true) {
  const key = nameOf(event);
  if (key === "f5") return "reload";
  if (event.ctrlKey || event.metaKey) return key === "r" ? "reload" : null;
  if (/^[0-9]$/.test(key)) return event.altKey ? null : key;
  const action = ACTIONS.get(key) ?? null;
  // With Alt a move goes past the steps; the other keys with Alt are the system's.
  if (event.altKey && !MOVES.has(action)) return null;
  if (event.shiftKey && key === "r") return "again";
  if (event.shiftKey && key === " ") return "back";
  if (event.shiftKey && key === "arrowleft") return "first";
  if (event.shiftKey && key === "arrowright") return "last";
  if (!pen && INK.has(action)) return action === "pen" ? "back" : null;
  return action;
}

/**
 * Whether a press, while a black or a white screen is up, brings the slide back and does nothing else that time. Any key does, so that
 * nobody has to know which; but not one that is held with another, one that has no character (Shift, the sound's keys, Tab, which goes
 * to the tools) or a figure, which is the start of a slide's number.
 *
 * @param {KeyboardEvent} event the press
 * @param {string | null} action what `actionOf` gave for it
 * @param {boolean} [presenter] it is the presenter's window, which has keys of its own
 */
export function showsAgain(event, action, presenter = false) {
  if (action === null) return !(event.ctrlKey || event.metaKey || event.altKey) && (event.key.length === 1 || event.key === "Backspace" || event.key === "Delete");
  return !(STAYS.has(action) || /^[0-9]$/.test(action) || (presenter && OWN.has(action)));
}

/** Whether an action takes the talk to another step or slide. */
export const isMove = (action) => MOVES.has(action);

/**
 * The keys of a presentation, as the list in the show says them: the keys, and what they do. The editor's keyboard shortcuts and its
 * "Presenting" card read this same list, so the show and the help for it cannot differ.
 */
export const SHOW_KEYS = [
  ["→  Space", "Next step, then the next slide"],
  ["←  Shift Space", "Back a step, then the slide before"],
  ["↓  ↑", "Into and out of the backup slides"],
  ["Home  End", "First and last slide"],
  ["O  G", "All the slides"],
  ["1 2 … Enter", "Go to a slide by its number"],
  ["B  .", "Black screen"],
  ["W  ,", "White screen"],
  ["L", "Laser pointer"],
  ["F", "Full screen"],
  ["?", "This list"],
];

/** The keys the app's show adds: it can draw on the slide, and has the notes and the questions. The exported page has none of it. */
export const INK_KEYS = [
  ["P", "Pen"],
  ["H", "Highlighter"],
  ["E", "Clear the ink on this slide"],
  ["Z", "Show a part of the slide larger"],
  ["M", "Your notes on this screen"],
  ["Q", "Note a question"],
];

/** What a deck with living animations adds: R in the show, and Shift R where R is the timer's. */
export const AGAIN_KEY = ["R", "Play the slide's animations again"];
export const AGAIN_KEY_PRESENTER = ["Shift R", "Play the slide's animations again"];

/** The keys the show adds when the presenter's view can be opened, and when the show can be left. */
export const PRESENTER_KEY = ["S", "Presenter view"];
export const LEAVE_KEY = ["Esc", "Close what is open, then leave"];

/** The keys of the presenter's own window, which times the talk. */
export const TIMER_KEYS = [
  ["T", "Pause or start the timer"],
  ["R", "Start the timer again"],
];
