// The extension's service worker: it makes the right-click menu once, when the
// extension is installed or updated, and sends what a click chose, what the popup
// hands it, and what waited since the browser or the extension was last running.
import { areaIn } from "./area.js";
import { makeMenus, onArea, onMenuClick, sendNow } from "./background.js";
import { badge, isSendNow, pickArea, readTab, send, shoot, storage } from "./browser.js";
import { crop } from "./crop.js";
const env = {
    storage,
    read: readTab,
    send,
    badge,
    addMenu: (item) => chrome.contextMenus.create({ id: item.id, title: item.title, contexts: [...item.contexts] }),
    clearMenus: () => chrome.contextMenus.removeAll(),
    pickArea,
    shoot,
    crop,
    later: (then, ms) => void setTimeout(then, ms),
};
chrome.runtime.onInstalled.addListener(() => {
    void makeMenus(env);
    void sendNow(env);
});
chrome.runtime.onStartup.addListener(() => void sendNow(env));
chrome.contextMenus.onClicked.addListener((info, tab) => void onMenuClick(env, { ...info, menuItemId: String(info.menuItemId) }, tab));
chrome.runtime.onMessage.addListener((message, sender, answer) => {
    const area = areaIn(message);
    if (area && sender.tab) {
        // Answered when it is sent, so that the browser lets this go on until then.
        void onArea(env, area, sender.tab).finally(() => answer(null));
        return true;
    }
    if (!isSendNow(message))
        return false;
    void sendNow(env).then(answer, () => answer({}));
    // The answer comes later.
    return true;
});
