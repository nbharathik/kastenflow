// What was typed at the top of Home, asked: a new chat with the assistant, in
// the form the person has it. Loaded when it is first used.

import { openChat } from "../chat/frame";
import { giveBack } from "../chat/message-drafts";
import { useChat } from "../chat/store";

export async function askAssistant(question: string): Promise<void> {
  const chat = useChat.getState();
  const id = chat.start({ open: true, follow: false });
  openChat();
  // Not sent (no AI is set up yet): the words wait in the message box.
  if (!(await chat.send(id, question))) giveBack(id, question);
}
