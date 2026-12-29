// An answer as a screen reader hears it: that it began, then each paragraph
// once it is whole, then how it ended. The log itself keeps silent: it changes
// with every few letters that arrive, and was read out in scraps.

import { useEffect, useRef } from "react";

import { say } from "../../../lib/say";
import { plainText } from "../markdown/plain";
import { answerText, type Answer, type Thread } from "../thread";

const ENDINGS: Partial<Record<Answer["status"], string>> = { done: "Answer finished", error: "Answer failed", paused: "Answer paused" };

const answerOf = (thread: Thread): Answer | null => {
  const last = thread.messages.at(-1);
  return last?.role === "assistant" ? last : null;
};

const paragraphs = (answer: Answer | null): string[] => (answer ? answerText(answer).split(/\n\s*\n/).filter((p) => p.trim()) : []);

/** Says the newest answer of `thread` as it comes in. What was there when it was opened is not said. */
export function useHeardAnswer(thread: Thread): void {
  const heard = useRef<{ thread: string; streaming: boolean; count: number } | null>(null);
  useEffect(() => {
    const was = heard.current?.thread === thread.id ? heard.current : null;
    const streaming = thread.streaming;
    if (!streaming && !was?.streaming) {
      heard.current = { thread: thread.id, streaming, count: 0 };
      return;
    }
    const answer = answerOf(thread);
    const all = paragraphs(answer);
    // The last one is still being written, until the answer ends.
    const whole = streaming ? Math.max(0, all.length - 1) : all.length;
    const began = streaming && was !== null && !was.streaming;
    const from = began ? 0 : (was?.count ?? whole);
    heard.current = { thread: thread.id, streaming, count: Math.max(from, whole) };
    if (began) say("Answering");
    for (const paragraph of all.slice(from, whole)) say(plainText(paragraph));
    if (!streaming) say((answer && ENDINGS[answer.status]) ?? "");
  }, [thread]);
}
