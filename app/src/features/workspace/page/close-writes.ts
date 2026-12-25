// Quitting, restarting or hiding the desktop window writes what is still
// waiting first: the app holds the request (src-tauri/src/closing) until this
// says that the pages and the chats are written. When something cannot be
// written, its words are kept on this computer and the person is asked before
// the app goes (leaving.ts). The browser preview writes as the page is hidden.

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect } from "react";

import { inWindow } from "../../../lib/api";
import { writeWaiting } from "./before-exit";
import { askToLeave, beforeClosing, type Follows } from "./leaving";
import { flushBeforeLeaving } from "./open-page";

/** For something in the app that goes on afterwards: a backup from the tray, an update. Without an answer it knows that saving is not done. */
async function writeFirst(id: number): Promise<void> {
  const { files, busy } = await writeWaiting();
  // Unheard, it counts as no answer: an update waits, and a backup takes what is written.
  if (!busy) await invoke("pages_saved", { id, unsaved: files.map((file) => file.title.trim() || "Untitled") }).catch(() => {});
}

export function useWritesOnClose(): void {
  useEffect(() => {
    if (!inWindow()) {
      const hide = () => void flushBeforeLeaving();
      window.addEventListener("pagehide", hide);
      return () => window.removeEventListener("pagehide", hide);
    }
    const listening = [
      listen<Follows>("kasten://closing", ({ payload }) => void beforeClosing(payload)),
      listen<"quit" | "restart">("kasten://closing-asks", ({ payload }) => void askToLeave(payload)),
      listen<number>("kasten://write-first", ({ payload }) => void writeFirst(payload)),
    ];
    return () => {
      for (const one of listening) void one.then((stop) => stop(), () => {});
    };
  }, []);
}
