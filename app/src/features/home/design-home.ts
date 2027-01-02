// "Ask AI to design Home": a new chat about the page that is Home (made first
// where there is none), with what an AI has to know to design it standing
// ready in the message box. The person adds how it should look and sends it;
// what it changes goes the way of every change in the chat.

import { openProviders } from "../chat/actions";
import { noteChip } from "../chat/context";
import { openChat } from "../chat/frame";
import { notSent } from "../chat/hidden-chips";
import { hasNoProvider } from "../chat/no-provider";
import { makeReady } from "../chat/ready-action";
import { useChat } from "../chat/store";
import { loadHidden, useHiddenStore } from "../hidden-from-ai/store";
import { HOME } from "../workspace/layout";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { ownHome, saidOwnHome } from "./own-home";
import { HOME_PARTS, partLink } from "./parts";

/** What goes with the person's own words: what Home is, what can stand on it, and what makes a good one. */
export function designWords(title: string): string {
  return [
    `Design my Home. It is the page “${title}”, which opens first and shows what I need at a glance, over the whole width of the window.`,
    "Read it with `read_page_blocks`, then change it with `edit_page`. Keep what I do not mention, and do not repeat the page's title as a heading.",
    `Home's own parts are live. Each is a line of its own, to add, move or take out: ${HOME_PARTS.map((part) => `\`![[${partLink(part)}]]\``).join(", ")}.`,
    "Everything else a page can hold fits beside them: columns, views of my databases, galleries of pages, whiteboards, diagrams, callouts, toggles, tables and pictures, small live blocks from `widget` (a counter, a countdown, a chart), and a block you design yourself with `smart_create`, where smart pages are on.",
    "Look first at what I have (`list_projects`, `list_tags`) and show only what is there. Two or three columns, what matters most at the top left, short headings, no filler and nothing made up.",
    "If I did not say how it should look, make it calm and clear. Say in two sentences what you changed.",
  ].join("\n\n");
}

export async function designHome(): Promise<void> {
  const { toast, go } = useWorkspace.getState();
  // The providers load when the chat first draws, which may not have happened yet.
  if (useChat.getState().providers === null) await useChat.getState().loadProviders();
  const { providers, providersError } = useChat.getState();
  if (providersError) return toast(`Could not read your AI providers: ${providersError}`, "failed");
  if (hasNoProvider(providers)) return toast("Set up an AI provider in Settings to have it design your Home", { label: "Set up", run: () => openProviders() });
  const home = await ownHome();
  if (!home) return;
  go(HOME);
  const chip = noteChip(home.page);
  await loadHidden();
  if (notSent(chip, useHiddenStore.getState().paths)) return toast(`“${titleOf(home.page)}” is hidden from AI. Its “…” menu shows it to AI again`);
  const id = useChat.getState().start({ context: [chip], open: true, follow: false });
  makeReady(id, { title: "Design Home", words: designWords(titleOf(home.page)), ask: "How should your Home look? Or press Enter to let the AI choose", from: [] });
  openChat();
  if (home.made) saidOwnHome(home.made);
}
