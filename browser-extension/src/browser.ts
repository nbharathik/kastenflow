// Chrome's and Edge's own objects, fitted to what the rest of the extension
// asks for (`env.ts`). The only file that names `chrome` besides the two entries and the
// overlay that is sent into a page (`area-pick.ts`).

import { pickArea as draw } from "./area-pick.js";
import type { Mark } from "./background.js";
import { sendWaiting as sendFromHere, type Outcome } from "./deliver.js";
import type { PageRead, ReadTab, StorageArea, Tab } from "./env.js";
import { readPage } from "./page.js";

const local = chrome.storage.local;
export const storage: StorageArea = { get: (keys) => local.get(keys), all: () => local.get(null), set: (items) => local.set(items), remove: (keys) => local.remove(keys) };

/** Runs `readPage` in a tab; null when the browser will not (its own pages, the web store). */
export const readTab: ReadTab = async (tabId) => {
  try {
    const [first] = await chrome.scripting.executeScript({ target: { tabId }, func: readPage });
    return (first?.result as PageRead | undefined) ?? null;
  } catch {
    return null;
  }
};

/** Lays the overlay of `area-pick.ts` over a tab. */
export async function pickArea(tabId: number): Promise<boolean> {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, func: draw });
    return true;
  } catch {
    return false;
  }
}

/** The tab in front, as it is seen: the browser allows it for the tab the person asked for it in, until that goes to another page. */
export const shoot = (windowId: number | undefined): Promise<string> => chrome.tabs.captureVisibleTab(windowId, { format: "png" });

/** The tab in front in the window the popup opened from. */
export async function activeTab(): Promise<Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

const COLOURS: Record<Mark, string> = { good: "#2f7d4f", bad: "#b3402f", waits: "#6b6b6b" };

/** A tick, a mark or a number on the toolbar button; an empty text takes it off. */
export function badge(text: string, mark: Mark): void {
  void chrome.action.setBadgeText({ text });
  if (text) void chrome.action.setBadgeBackgroundColor({ color: COLOURS[mark] });
  const waiting = mark === "waits" && text ? ` (${text} waiting)` : "";
  void chrome.action.setTitle({ title: `Send to KastenFlow${waiting}` });
}

const SEND_NOW = "send-now";
/** Whether a message is the popup's request to send what waits. */
export const isSendNow = (message: unknown): boolean => message === SEND_NOW;

/** Asks the service worker to send what waits: it goes on when the popup is closed. A worker still running from before an
 * update does not know the message; what waits is then sent from here. */
export async function sendWaiting(): Promise<Record<string, Outcome>> {
  const answer: unknown = await chrome.runtime.sendMessage(SEND_NOW).catch(() => null);
  return answer && typeof answer === "object" ? (answer as Record<string, Outcome>) : sendFromHere({ storage, send });
}

export const send = (url: string, init: RequestInit): Promise<Response> => fetch(url, init);
