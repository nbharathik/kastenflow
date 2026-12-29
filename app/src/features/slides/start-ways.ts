// The ways to begin a deck that are not a design, as the New deck menu and the start row of the Slides page both offer them.

import { type ReactNode, useEffect, useRef, useState } from "react";

import { hasNoProvider } from "../chat/no-provider";
import { useChat } from "../chat/store";
import { writeTalk } from "../talk/state";
import { useWorkspace } from "../workspace/store";
import { useImport } from "./ImportButton";
import { startFromOutline } from "./start-from";

export interface StartWays {
  /** A deck is being made. */
  making: boolean;
  /** A PowerPoint file is being read. */
  importing: boolean;
  /** Runs one way at a time: two quick presses make one deck. */
  make(job: () => Promise<unknown>): void;
  talk(): void;
  outline(): void;
  powerpoint(): void;
  /** The file field PowerPoint asks with. Put it somewhere in what is drawn: it is out of sight. */
  field: ReactNode;
}

export function useStartWays(project: string | null = null): StartWays {
  const { busy, choose, field } = useImport({ project });
  const [making, setMaking] = useState(false);
  const running = useRef(false);
  const make = (job: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    setMaking(true);
    // Each way tells the person itself when it fails.
    void job().finally(() => {
      running.current = false;
      setMaking(false);
    });
  };
  return { making, importing: busy, make, talk: () => make(writeTalk), outline: () => make(startFromOutline), powerpoint: choose, field };
}

/** Whether there is an assistant to ask: not before it is known, and not when none is set up. */
export function useAssistantThere(): boolean {
  const providers = useChat((s) => s.providers);
  useEffect(() => {
    if (useChat.getState().providers !== null) return;
    // After what the page shows first: only a word at the end of a line waits for it.
    const timer = setTimeout(() => {
      const chat = useChat.getState();
      chat.ensure();
      void chat.loadProviders();
    }, 300);
    return () => clearTimeout(timer);
  }, []);
  return providers !== null && !hasNoProvider(providers);
}

/** Opens a new chat with the beginning of the request in its box, for the person to finish. */
export async function askForDeck(): Promise<void> {
  try {
    const { startDraft } = await import("../diagrams/ai/actions");
    startDraft([], "Make a deck about ");
  } catch (error) {
    useWorkspace.getState().toast(`The chat could not be opened: ${error instanceof Error ? error.message : String(error)}`, "failed");
  }
}
