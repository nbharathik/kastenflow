// Quitting, restarting or hiding the desktop window writes what is still
// waiting first: the app holds the request (src-tauri/src/closing) until this
// says that the pages and the chats are written. When something cannot be
// written, its words are kept on this computer and the person is asked before
// the app goes (leaving.ts). The browser preview writes as the page is hidden.

import { useEffect } from "react";

import { inWindow } from "../../../lib/api";
import { listenHere } from "../../../lib/listen-here";
import { answerForWindow } from "./before-exit";
import { askToLeave, beforeClosing, type Follows } from "./leaving";
import { flushBeforeLeaving } from "./open-page";

export function useWritesOnClose(): void {
  useEffect(() => {
    if (!inWindow()) {
      const hide = () => void flushBeforeLeaving();
      window.addEventListener("pagehide", hide);
      return () => window.removeEventListener("pagehide", hide);
    }
    const listening = [
      listenHere<Follows>("kasten://closing", ({ payload }) => void beforeClosing(payload)),
      listenHere<"quit" | "restart">("kasten://closing-asks", ({ payload }) => void askToLeave(payload)),
    ];
    const stopAnswering = answerForWindow();
    return () => {
      stopAnswering();
      for (const one of listening) void one.then((stop) => stop(), () => {});
    };
  }, []);
}
