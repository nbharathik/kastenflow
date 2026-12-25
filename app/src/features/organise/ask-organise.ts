// "Organise with AI…": a chat of its own, sent a ready message that asks the
// assistant to read the project and to propose one plan. Nothing changes by
// that: the plan waits, and its card in the chat leads to the dialog.

import type { NoteMeta } from "../../lib/vault/types";
import { openProviders } from "../chat/actions";
import { noteChip } from "../chat/context";
import { openChat } from "../chat/frame";
import { hasNoProvider } from "../chat/no-provider";
import { useChat } from "../chat/store";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";

/** What the assistant is asked, in words the person can read and could have written. */
export function organiseWords(project: NoteMeta): string {
  return [
    `Organise the project [[${titleOf(project)}]] (its folder is \`${project.project}\`).`,
    "Read its outline and its duplicates first, and the pages you are unsure about.",
    "Then propose one plan with the `organise_project` tool: pages to move, rename, put inside another page, tag, merge or split, missing links, and tasks to lift out, each with its reason in a few words.",
    "Change nothing yourself. Leave out what is only a matter of taste. I look through the plan and tick what I want.",
  ].join(" ");
}

/** Asks for the plan in a new chat; leads to Settings when no AI is set up. */
export async function askToOrganise(project: NoteMeta): Promise<void> {
  const chat = useChat.getState();
  const setUp = () =>
    useWorkspace.getState().toast("Set up an AI provider in Settings to organise with AI. “Tidy this project” works without one.", { label: "Set up", run: () => openProviders() });
  // The providers load when the chat first draws, which may not have happened yet.
  if (chat.providers === null) await chat.loadProviders();
  const { providers, providersError } = useChat.getState();
  if (providersError) return void useWorkspace.getState().toast(`Could not read your AI providers: ${providersError}`, "failed");
  if (hasNoProvider(providers)) return setUp();
  const id = chat.start({ context: [noteChip(project)], open: true, follow: false });
  openChat();
  if (!(await chat.send(id, organiseWords(project)))) setUp();
}
