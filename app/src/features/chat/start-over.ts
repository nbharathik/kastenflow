// A question that no longer fits its chat, asked again in a new one: the same
// AI, the same way of writing and the same context, without what was said
// before. The new chat is made the way the place that shows the old one makes
// them, so a page's or a deck's tie goes with it; the old chat stays listed.

import { giveBack } from "./message-drafts";
import { useChat } from "./store";
import { lastQuestion } from "./thread";
import { writeChoiceOf } from "./writes";

/** Makes the new chat of a place from the one it shows, and shows it; the new chat's id. */
export type NewChat = (from: string) => Promise<string>;

/** The Chat view's and the dock's way. */
const inTheList: NewChat = async (from) => {
  const chat = useChat.getState();
  const thread = chat.threads[from];
  const options = { open: true, ...(thread?.follow === false ? { follow: false } : {}) };
  return thread?.bound ? chat.newThreadFrom(from, options) : chat.start(options);
};

/** Asks the newest question of `id` in a new chat. Whether it went; if not, its words wait in the new chat's message box. */
export async function askInNewChat(id: string, newChat: NewChat = inTheList): Promise<boolean> {
  const before = useChat.getState().threads[id];
  const asked = lastQuestion(before);
  if (!before || !asked) return false;
  const next = await newChat(id);
  const chat = useChat.getState();
  if (before.provider) chat.choose(next, before.provider, before.model);
  if (before.settings) chat.setSettings(next, before.settings);
  if (before.allowImages) chat.setAllowImages(next, true);
  chat.setWrites(next, writeChoiceOf(before));
  for (const chip of before.context) chat.addChip(next, chip);
  const went = await chat.send(next, asked.text, asked.attachments);
  if (!went) giveBack(next, asked.text);
  return went;
}
