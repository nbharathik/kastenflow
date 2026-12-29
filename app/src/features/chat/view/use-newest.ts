import { useChat } from "../store";
import type { Answer } from "../thread";

/** Whether `answer` is the newest message of the thread: the only one that can be asked again. */
export function useNewest(answer: Answer, thread: string): boolean {
  return useChat((s) => {
    const messages = s.threads[thread]?.messages;
    return messages?.[messages.length - 1]?.id === answer.id;
  });
}
