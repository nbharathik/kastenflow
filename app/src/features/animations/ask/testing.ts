// For the tests of this folder: a model that answers from a list, and what a check of a program found.

import type { CheckResult } from "@kasten-slides/animation";

import { useWorkspace } from "../../workspace/store";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useChat } from "../../chat/store";
import { resetChat, type Scripted, scriptedChat } from "../../chat/test-kit";
import type { WriteRequest, Written } from "../../chat/types";

export type Answers = (string | Error | ((request: WriteRequest) => Promise<Written>))[];

export const programSaying = (title: string): string => `title("${title}");\nplay(create(circle()));\n`;

/** An empty vault and a chat whose model gives `answers`, one for each request. */
export async function modelAnswering(answers: Answers): Promise<{ asked: WriteRequest[]; stops: string[]; vault: MemoryVault }> {
  const asked: WriteRequest[] = [];
  const stops: string[] = [];
  const base = scriptedChat();
  const client: Scripted = {
    ...base,
    async write(request, onText) {
      asked.push(request);
      const next = answers.shift();
      if (next === undefined) throw new Error("The model was asked once too often");
      if (next instanceof Error) throw next;
      if (typeof next === "function") return next(request);
      onText(next);
      return { text: next, stopped: false, note: null };
    },
    stopWrite: async (id) => void stops.push(id),
  };
  resetChat(client);
  await useChat.getState().loadProviders();
  const vault = new MemoryVault({});
  useWorkspace.setState({ client: vault, toasts: [] });
  return { asked, stops, vault };
}

const remark = (message: string) => ({ message, line: 2 });

/** A check that found this many things, or with `error` that it does not run. */
export function found(warnings: number, error?: string): CheckResult {
  return {
    ok: !error && warnings === 0,
    error: error ? { kind: "program", message: error, line: 2 } : null,
    warnings: Array.from({ length: warnings }, (_, i) => remark(`Thing ${i + 1}`)),
    steps: error ? [] : [{ name: "One", seconds: 1 }, { name: "Two", seconds: 2 }],
    seconds: error ? null : 3,
    controls: [],
    description: "",
    logs: [],
    sheet: null,
    still: error ? null : { step: 1, time: 2, svg: "<circle/>" },
    settings: null,
  };
}
