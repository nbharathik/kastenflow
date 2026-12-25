// A ```widget fence of an answer, where Markdown would show code. What draws
// it loads with the first one; the chat starts without it. Outside an
// answer, and with "Live blocks in answers" off, it is the code it is.

import { useContext, useEffect, useState, type ReactNode } from "react";

import { AnswerScopeContext } from "./answer-scope";
import { useLiveBlocks } from "./live-blocks";

type Drawer = typeof import("./ChatBlock").ChatBlock;

let loaded: Drawer | null = null;
let loading: Promise<Drawer> | null = null;
const load = (): Promise<Drawer> =>
  (loading ??= import("./ChatBlock").then(
    (m) => (loaded = m.ChatBlock),
    (err: unknown) => {
      // The next one tries again.
      loading = null;
      throw err;
    },
  ));

/** Whether a fence's word names a widget. */
export const isWidget = (lang: string): boolean => lang.toLowerCase() === "widget";

/** `src` is the fence as it was written, when known: it tells whether the block is whole. `code` draws it as code. */
export function LiveFence({ text, src, code }: { text: string; src?: string; code: ReactNode }) {
  const scope = useContext(AnswerScopeContext);
  const on = useLiveBlocks() && scope !== null;
  const [state, setState] = useState<"loading" | "ready" | "failed">(loaded ? "ready" : "loading");
  useEffect(() => {
    if (!on || loaded) return;
    let alive = true;
    load().then(
      () => alive && setState("ready"),
      () => alive && setState("failed"),
    );
    return () => {
      alive = false;
    };
  }, [on]);
  if (!on || state === "failed") return code;
  const Block = loaded;
  if (!Block) return <p className="text-13 text-muted">Opening the block…</p>;
  return <Block text={text} closed={src !== undefined && /\n {0,3}(?:`{3,}|~{3,})[ \t]*$/.test(src)} scope={scope} code={code} />;
}
