/** What a key asks of a talk. `reload` is a key that would load the page again. */
export type KeyAction =
  | "next"
  | "back"
  | "down"
  | "up"
  | "first"
  | "last"
  | "go"
  | "overview"
  | "black"
  | "white"
  | "laser"
  | "pen"
  | "highlighter"
  | "erase"
  | "fullscreen"
  | "keys"
  | "presenter"
  | "leave"
  | "timer"
  | "restart"
  | "again"
  | "auto"
  | "magnify"
  | "notes"
  | "question"
  | "scroll"
  | "larger"
  | "smaller"
  | "reload";

/** The actions that take the talk to another step or slide. */
export type MoveAction = "next" | "back" | "down" | "up" | "first" | "last";

/** A figure typed for a slide's number. */
export type Figure = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9";

/** What is read of a key press. */
export type KeyPress = Pick<KeyboardEvent, "key"> & Partial<Pick<KeyboardEvent, "code" | "shiftKey" | "ctrlKey" | "metaKey" | "altKey">>;

/** What a key press asks of the talk, by its character; null when the key is not the talk's. `pen` (true when left out): the window can draw on the slide. */
export function actionOf(event: KeyPress, pen?: boolean): KeyAction | Figure | null;
/** Whether the press, while a black or a white screen is up, brings the slide back first and does nothing else that time. `presenter`: the window has keys of its own. */
export function showsAgain(event: KeyPress, action: KeyAction | Figure | null, presenter?: boolean): boolean;
/** Whether the action takes the talk to another step or slide. */
export function isMove(action: KeyAction | Figure | null): action is MoveAction;

/** A key (or keys) and what it does, as the show's list says them. */
export type KeyRow = readonly [keys: string, what: string];

/** The keys of a presentation. The show's `?` list, the editor's shortcuts dialog and its "Presenting" card all read this one list. */
export const SHOW_KEYS: readonly KeyRow[];
/** The pen, a part shown larger, the notes and a question: listed in the app's show. */
export const INK_KEYS: readonly KeyRow[];
/** R (Shift R in the presenter's window), listed when the deck has living animations. */
export const AGAIN_KEY: KeyRow;
export const AGAIN_KEY_PRESENTER: KeyRow;
/** S, listed when the presenter's view can be opened. */
export const PRESENTER_KEY: KeyRow;
/** Esc, listed when the show can be left. */
export const LEAVE_KEY: KeyRow;
/** The keys of the presenter's own window that time the talk. */
export const TIMER_KEYS: readonly KeyRow[];
