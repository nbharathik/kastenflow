// The file of an animation, opened for a panel, and read again when it changes: what an agent or another window did is seen at once.

import { type AnimationFile, readAnimation } from "@kasten-slides/animation/file";
import { useEffect, useState } from "react";

import type { AnimationHost, OpenedAnimation } from "../animation-host.ts";
import { why } from "./model.ts";

export interface OpenFile extends OpenedAnimation {
  path: string;
  file: AnimationFile;
}

/** The file at `path`, or why there is none. What was there stays until the next one is read. */
export function useFile(host: AnimationHost | undefined, path: string): { open: OpenFile | null; problem: string | null; again(): void } {
  const [open, setOpen] = useState<OpenFile | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!host) return;
    let gone = false;
    host.open(path).then(
      (opened) => {
        if (gone) return;
        try {
          setOpen({ ...opened, path, file: readAnimation(opened.text) });
          setProblem(null);
        } catch (error) {
          setProblem(why(error));
        }
      },
      (error: unknown) => !gone && setProblem(why(error)),
    );
    return () => {
      gone = true;
    };
  }, [host, path, count]);
  const again = () => setCount((n) => n + 1);
  useEffect(() => host?.watch?.((paths) => paths.includes(path) && again()), [host, path]);
  return { open, problem, again };
}
