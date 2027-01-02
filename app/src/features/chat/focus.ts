// Getting into the message box of the chat in front (front.ts) from anywhere,
// and back out of it. The chat's code may still be loading, or the chat
// folded, when its key is pressed: that the box was asked for is remembered,
// and what is typed meanwhile goes into a small field of its own and then into
// the box, never into the page. This file is part of the first window and
// names no chat store.

import { isShown } from "../../shell/visible-dom";
import { focusIsLost, placeOf, returnTo, type Place } from "../../ui/place";
import { useWorkspace } from "../workspace/store";
import { activeTab } from "../workspace/tabs";
import { chatIsOpen, otherChat, setChatOpen, useFront, type ChatForm } from "./front";

const BOX = 'textarea[aria-label="Message"]';
/** Chats that belong to one page or deck, with a box of their own. */
const OWN = ".kasten-ai-panels, .ks-ai";
/** How long the box is waited for; the chat then said why it is not there. */
const GIVE_UP_MS = 20_000;

/** What was selected in the page, or where its caret was, as the cursor left it for the chat. */
export interface LeftSelection {
  node: Node;
  /** Empty for a caret. */
  text: string;
}

let catcher: HTMLTextAreaElement | null = null;
/** Words typed for a box that did not come: the next opening, or the box itself, goes on from them. */
let kept = "";
let timer = 0;
let back: Place = [];
let left: LeftSelection | null = null;

/** Which of the window's two chats `el` is in; none for the Chat view, and for a page's or a deck's own chat. */
const chatOf = (el: Element | null) => (el?.closest<HTMLElement>(".kasten-chat-dock")?.dataset.chat as ChatForm | undefined) ?? null;

/** The message box of the chat in front: the Chat view's where that is in front, else that of the window's chat used last, and of any Chat
 * view only when that one is folded. None while the chat that was asked for is still coming. */
const chatBox = (): HTMLTextAreaElement | null => {
  const boxes = [...document.querySelectorAll<HTMLTextAreaElement>(BOX)].filter((el) => !el.closest(OWN) && isShown(el));
  const inView = boxes.find((el) => chatOf(el) === null) ?? null;
  if (chatViewInFront()) return inView;
  const { front } = useFront.getState();
  return boxes.find((el) => chatOf(el) === front) ?? (chatIsOpen(front) ? null : inView);
};

const inChat = (el: Element | null) => el === catcher || Boolean(el?.closest(".kasten-chat-dock, .kasten-ai-button"));

/** Remembers where the person is in the page, before the chat takes the cursor. */
export function rememberPage(): void {
  const now = document.activeElement;
  if (now && !inChat(now)) back = placeOf(now);
  const selection = window.getSelection();
  const node = selection?.anchorNode;
  const from = node instanceof Element ? node : node?.parentElement;
  if (selection && node && !inChat(from ?? null)) left = { node, text: selection.isCollapsed ? "" : selection.toString() };
}

/** What `rememberPage` saw, once. */
export function takeLeftSelection(): LeftSelection | null {
  const was = left;
  left = null;
  return was?.node.isConnected ? was : null;
}

function dropCatcher(): string {
  window.clearTimeout(timer);
  const words = catcher?.value ?? "";
  catcher?.remove();
  catcher = null;
  return words;
}

/** Stops waiting for the box; the words stay for it. */
const stopWaiting = (): void => {
  if (catcher) kept = dropCatcher();
};

/** Takes the keys until the box is there. */
function waitForBox(): void {
  if (catcher) return catcher.focus();
  const field = document.createElement("textarea");
  field.value = kept;
  kept = "";
  // Out of sight, but not hidden: a hidden field takes no keys.
  Object.assign(field.style, { position: "fixed", right: "0", bottom: "0", width: "1px", height: "1px", opacity: "0", pointerEvents: "none" });
  field.setAttribute("aria-label", "Message, opening the chat");
  field.addEventListener("keydown", (event) => {
    // Enter before there is a chat is a new line, which the person sees and can send.
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    foldChat();
  });
  document.body.append(field);
  catcher = field;
  field.focus({ preventScroll: true });
  timer = window.setTimeout(() => {
    // Nobody types into a field that cannot be seen for long.
    if (catcher && document.activeElement === catcher && !catcher.value) {
      dropCatcher();
      returnTo(back);
    }
  }, GIVE_UP_MS);
}

/** Takes the keys from now on, for a chat that is about to be opened from the page: what is typed belongs to it. */
export function catchTyping(): void {
  rememberPage();
  waitForBox();
}

/** What was typed since `catchTyping`, for the thread that was chosen for it. The keys are caught until the chat has its box. */
export function typedMeanwhile(): string {
  const words = kept + (catcher?.value ?? "");
  kept = "";
  if (catcher) catcher.value = "";
  return words;
}

/** The chat does not open after all: the cursor goes back to the page. */
export function stopCatching(): void {
  stopWaiting();
  leaveChat();
}

/** Whether the box was asked for and is not there yet. */
export const boxIsWanted = (): boolean => catcher !== null;

/** Puts the cursor in `box`, after words that were put there for the person to go on with ("My question: "). */
function enter(box: HTMLTextAreaElement): void {
  box.focus({ preventScroll: true });
  // A browser starts at the front of a box nobody has been in yet.
  if (box.value && box.selectionEnd === 0) box.setSelectionRange(box.value.length, box.value.length);
}

/** Called by a message box as it appears or can be written in: it gets the cursor, and `give` what was typed meanwhile, when it was asked for. */
export function takeWantedBox(box: HTMLTextAreaElement, give: (words: string) => void): void {
  if ((!catcher && !kept) || box.disabled || box !== chatBox()) return;
  const had = catcher !== null && (document.activeElement === catcher || document.activeElement === document.body);
  const words = kept + dropCatcher();
  kept = "";
  if (words) give(words);
  if (had) enter(box);
}

/** There is no box to write in (no AI is set up): the first thing to press gets the focus instead. */
export function giveUpBox(chat: HTMLElement): void {
  const now = document.activeElement;
  // The box may have the cursor already: it could be written in until the list of AIs was read.
  const had = now !== null && (now === catcher || (chat.contains(now) && now.matches(BOX)));
  stopWaiting();
  if (had) chat.querySelector<HTMLElement>(".kasten-chat-empty button")?.focus();
}

/** Puts the cursor in the message box in front; opens the chat when there is none. */
export function focusComposer(): void {
  const box = chatBox();
  if (box && !box.disabled) {
    stopWaiting();
    // A chat that is just folding away comes back.
    const form = chatOf(box);
    if (form && !chatIsOpen(form)) {
      setChatOpen(form, true);
      // It takes no focus until it is drawn as open again.
      requestAnimationFrame(() => enter(box));
    }
    enter(box);
    // A chat started in the same breath brings a box of its own, and this one goes with the cursor in it.
    requestAnimationFrame(() => {
      const next = !box.isConnected && focusIsLost() ? chatBox() : null;
      if (next) enter(next);
    });
    return;
  }
  rememberPage();
  // No AI is set up: the way to do so is what there is to press.
  if (box) return box.closest(".kasten-chat")?.querySelector<HTMLElement>(".kasten-chat-empty button")?.focus();
  if (!chatViewInFront()) setChatOpen(useFront.getState().front, true);
  waitForBox();
}

/** Gives the cursor back to where it was before the chat, when the chat has it or nothing does. */
export function leaveChat(): void {
  const now = document.activeElement;
  if (!now || now === document.body || inChat(now)) returnTo(back);
}

/** Folds a chat, the one in front unless it is named, and goes back to the page. A cursor in the other chat stays there. */
export function foldChat(form: ChatForm = useFront.getState().front): void {
  stopWaiting();
  if (chatOf(document.activeElement) !== otherChat(form)) leaveChat();
  setChatOpen(form, false);
}

/** The view of the tab in front. */
function placeInFront() {
  const { layout } = useWorkspace.getState();
  const pane = layout.panes.find((p) => p.id === layout.focus) ?? layout.panes[0];
  return pane ? { pane: pane.id, place: activeTab(pane).place } : null;
}

/** Whether the tab in front is the Chat view. */
export const chatViewInFront = (): boolean => placeInFront()?.place.view === "chat";

/** The chat's key: it opens the chat used last with the cursor in its box; with the cursor elsewhere it goes to the box; from the box it
 * folds the chat again. In front of the Chat view it is that view's box, and in a deck the deck's own assistant. */
export function chatShortcut(): void {
  if (chatIsOpen(useFront.getState().front)) {
    const box = chatBox();
    if (box && !box.disabled && document.activeElement !== box) return box.focus();
    return foldChat();
  }
  const front = placeInFront();
  if (front?.place.view === "slides" && front.place.path) {
    const { path } = front.place;
    void import("../slides/deck-ui").then((m) => m.wantAssistant(path, front.pane));
    return;
  }
  focusComposer();
}
