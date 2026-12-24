// The extension's service worker: it makes the right-click menu once, when the
// extension is installed or updated, and sends what a click chose, what the popup
// hands it, and what waited since the browser or the extension was last running.

import { makeMenus, onMenuClick, sendNow, type BackgroundEnv } from "./background.js";
import { badge, isSendNow, readTab, send, storage } from "./browser.js";

const env: BackgroundEnv = {
  storage,
  read: readTab,
  send,
  badge,
  addMenu: (item) => chrome.contextMenus.create({ id: item.id, title: item.title, contexts: [...item.contexts] }),
  clearMenus: () => chrome.contextMenus.removeAll(),
  later: (then, ms) => void setTimeout(then, ms),
};

chrome.runtime.onInstalled.addListener(() => {
  void makeMenus(env);
  void sendNow(env);
});
chrome.runtime.onStartup.addListener(() => void sendNow(env));
chrome.contextMenus.onClicked.addListener((info, tab) => void onMenuClick(env, { ...info, menuItemId: String(info.menuItemId) }, tab));
chrome.runtime.onMessage.addListener((message, _sender, answer) => {
  if (!isSendNow(message)) return false;
  void sendNow(env).then(answer, () => answer({}));
  // The answer comes later.
  return true;
});
