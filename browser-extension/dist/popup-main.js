// The popup's entry: fits the browser to `PopupEnv` and starts it in the page.
import { activeTab, badge, pickArea, readTab, send, sendWaiting, storage } from "./browser.js";
import { startPopup } from "./popup.js";
const root = document.getElementById("app");
if (root) {
    void startPopup({
        storage,
        activeTab,
        read: readTab,
        pickArea,
        send,
        sendWaiting,
        clearBadge: () => badge("", "waits"),
        close: () => window.close(),
        browser: /\bEdg\//.test(navigator.userAgent) ? "Edge" : "Chrome",
    }, root);
}
