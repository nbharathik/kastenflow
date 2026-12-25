// The quiet row of tools at the foot of the presenter's view: the pointer, the pen, zoom and the black screen, each with its key, and one
// list with everything else. The pen's colours are there only while a pen is in hand. The tools come up after the slide and the notes.

import { type JSX, useSyncExternalStore } from "react";

import { InkTools, useInkKeys } from "./ink/InkTools.tsx";
import type { InkSnapshot, InkStore } from "./ink/store.ts";
import type { IconName } from "../editor/ui/Icon.tsx";
import { MoreMenu, type MoreMenuProps } from "./MoreMenu.tsx";
import { PvIcon } from "./PvIcon.tsx";

const NO_INK: Pick<InkSnapshot, "tool" | "laser"> = { tool: null, laser: false };

export interface PresenterToolsProps extends Omit<MoreMenuProps, "highlighter" | "onHighlighter"> {
  ink?: InkStore | undefined;
  /** The slide is shown larger where the pointer was; left out where the show cannot do it. */
  zoom?: { on: boolean; toggle(): void } | undefined;
  /** The black screen or the white one is up. */
  blank: boolean;
  onBlank(): void;
}

const never = (): (() => void) => () => {};

export function PresenterTools({ ink, zoom, blank, onBlank, ...menu }: PresenterToolsProps): JSX.Element {
  const held = useSyncExternalStore<Pick<InkSnapshot, "tool" | "laser">>(ink?.subscribe ?? never, () => ink?.getSnapshot() ?? NO_INK);
  const tool = (icon: IconName, label: string, key: string, on: boolean, run: () => void, title: string) => (
    <button type="button" className="ks-pv-tool" aria-pressed={on} onClick={run} title={`${title} (${key})`}>
      <PvIcon name={icon} />
      <span className="ks-pv-tool-label">{label}</span>
      <kbd className="ks-pv-key">{key}</kbd>
    </button>
  );
  return (
    <div className="ks-pv-tools" role="toolbar" aria-label="Presenter tools">
      {ink ? tool("mouse-pointer-2", "Pointer", "L", held.laser, () => ink.setLaser(!held.laser), "A red point on the audience's screen") : null}
      {ink ? tool("pen-line", "Pen", "P", held.tool === "pen", () => ink.toggleTool("pen"), "Draw on the slide") : null}
      {zoom ? tool(zoom.on ? "zoom-out" : "zoom-in", "Zoom", "Z", zoom.on, zoom.toggle, "Show a part of the slide larger, where the pointer is") : null}
      {tool("eye-off", "Black", "B", blank, onBlank, blank ? "Show the slide again" : "Black screen")}
      <MoreMenu {...menu} {...(ink ? { highlighter: held.tool === "highlighter", onHighlighter: () => ink.toggleTool("highlighter") } : {})} />
    </div>
  );
}

/** The pen's colours and what goes with them, in the place of the filmstrip while a pen is in hand; and the keys of the ink. */
export function PenStrip({ ink }: { ink: InkStore }): JSX.Element | null {
  useInkKeys(ink, true);
  return <InkTools store={ink} pickers />;
}
