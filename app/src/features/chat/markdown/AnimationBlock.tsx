// An ```animation block: in an answer of the chat it is the animation itself, loaded with the first one; elsewhere it is code.

import { lazy, Suspense, useContext } from "react";

import { AnswerPlaceContext } from "./answer-place";
import { CodeBlock } from "./CodeBlock";

const ChatAnimation = lazy(() => import("../../animations/ask/ChatAnimation").then((m) => ({ default: m.ChatAnimation })));

/** Whether a fenced block's source ends with the fence that closes it. */
export function isClosed(src: string): boolean {
  const lines = src.trimEnd().split("\n");
  const open = /^ {0,3}(`{3,}|~{3,})/.exec(lines[0] ?? "")?.[1];
  const last = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(lines.length > 1 ? lines.at(-1)! : "")?.[1];
  return Boolean(open && last && last[0] === open[0] && last.length >= open.length);
}

/** `src` is the block as it was written; a block inside a list or a quote has none, and counts as whole once the answer has ended. */
export function AnimationBlock({ text, src }: { text: string; src?: string }) {
  const place = useContext(AnswerPlaceContext);
  if (!place) return <CodeBlock lang="animation" text={text} />;
  return (
    <Suspense fallback={<div aria-hidden="true" style={{ aspectRatio: "16 / 9" }} />}>
      <ChatAnimation code={text} closed={src === undefined ? !place.live : isClosed(src)} place={place} />
    </Suspense>
  );
}
