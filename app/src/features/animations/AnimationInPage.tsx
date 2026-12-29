// A living animation inside a page's text, with its small bar. The page around it holds only the picture's Markdown.

import { useRef } from "react";

import type { AnimationMount } from "../pages/editor/links";
import { AnimationTools } from "./Tools";
import { VaultAnimation } from "./VaultAnimation";

export function AnimationInPage({ path, how }: { path: string; how: AnimationMount }) {
  const box = useRef<HTMLDivElement>(null);
  /** Keys come here from inside the picture's frame. Escape leaves it; the others do what they do on the picture itself. */
  const keyInside = ({ key }: { key: string }) => {
    if (key === "Escape") how.onLeave?.();
    else box.current?.querySelector(".ka")?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  };
  return (
    <div ref={box} className="kasten-animation-living">
      <VaultAnimation path={path} onKey={keyInside} />
      <AnimationTools path={path} actions={how.actions} onRemove={how.onRemove} className="kasten-animation-bar" />
    </div>
  );
}
