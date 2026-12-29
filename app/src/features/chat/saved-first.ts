// What the assistant reads and changes is the vault's files, so what is typed
// in the window is saved before a question goes, or an action works on a page.
// The question is sent all the same when something could not be saved: the
// person is told what the assistant does not see.

import { notSavedWords } from "../workspace/page/not-saved";
import { flushOpenPage } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import type { ChatClient } from "./client";

async function saved(): Promise<void> {
  const left = await flushOpenPage();
  if (left.length > 0) useWorkspace.getState().toast(`${notSavedWords(left)}, so the assistant works without your last words there`);
}

/** `client`, with what is open in the window saved before a call that has the assistant look at the vault. */
export function savedFirst(client: ChatClient): ChatClient {
  return {
    ...client,
    send: (request) => saved().then(() => client.send(request)),
    continueTurn: (chat) => saved().then(() => client.continueTurn(chat)),
    runAction: (run, onText) => saved().then(() => client.runAction(run, onText)),
    recalcChanges: (chat) => saved().then(() => client.recalcChanges(chat)),
  };
}
