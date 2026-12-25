// Everything the presenter's window can do that is not on the row of tools: one list, with a page of its own for how the window is laid
// out and one for how the show runs. Nothing here is written into the deck.

import { type JSX, useState } from "react";

import { type Panel, PRESETS, isLastPanel } from "./presenter-layout/layout.ts";
import type { LayoutControls } from "./presenter-layout/useLayout.ts";
import { PvIcon } from "./PvIcon.tsx";
import { PvItem, PvPopup } from "./PvPopup.tsx";
import type { ShowLook } from "./show-look.ts";

const PANELS: readonly { panel: Panel | "clock"; label: string }[] = [
  { panel: "now", label: "Current slide" },
  { panel: "next", label: "Next slide" },
  { panel: "notes", label: "Notes" },
  { panel: "clock", label: "Time" },
];

/** The waits a show that moves on by itself offers, in seconds. */
const WAITS = [5, 10, 30];

export interface MoreMenuProps {
  controls: LayoutControls;
  /** The white screen is up. */
  white: boolean;
  /** What the deck itself says about looping and moving on, as the show starts with it. */
  initial: { loop: boolean; auto: number };
  /** Asks the show for a setting, for this showing only; without it what needs the show is left out. */
  onLook?: ((look: ShowLook) => void) | undefined;
  onOverview(): void;
  onKeys(): void;
  onResize(by: number | "reset"): void;
  /** The notes scroll by themselves. */
  scrolling: boolean;
  onScrolling(): void;
  /** Starts timing a run-through; left out while one is timed, and where none can be kept. */
  onRehearse?: (() => void) | undefined;
  /** Opens the line for a question from the audience. */
  onQuestion?: (() => void) | undefined;
  onClose?: (() => void) | undefined;
  highlighter?: boolean;
  onHighlighter?: () => void;
}

type Page = "main" | "layout" | "show";

export function MoreMenu(props: MoreMenuProps): JSX.Element {
  const { controls, white, initial, onLook, scrolling } = props;
  const { layout } = controls;
  const [page, setPage] = useState<Page | null>(null);
  // What was asked of the show this showing, for the ticks (the show starts as the deck says).
  const [look, setLook] = useState({ cursor: false, numbers: false, loop: initial.loop, auto: initial.auto });
  const ask = (part: Partial<typeof look>) => () => {
    setLook((now) => ({ ...now, ...part }));
    onLook?.(part);
  };
  const pick = (run: () => void) => () => {
    setPage(null);
    run();
  };
  const back = <PvItem label="Back" onPick={() => setPage("main")} />;
  const rule = <hr className="ks-pv-menu-rule" />;

  const main = (
    <>
      <PvItem label="All slides" hint="G" onPick={pick(props.onOverview)} />
      {props.onQuestion ? <PvItem label="Note a question" hint="Q" onPick={pick(props.onQuestion)} /> : null}
      {props.onHighlighter ? <PvItem label="Highlighter" hint="H" checked={props.highlighter === true} onPick={pick(props.onHighlighter)} /> : null}
      {onLook ? <PvItem label="White screen" hint="W" checked={white} onPick={pick(() => onLook({ white: !white }))} /> : null}
      {onLook ? <PvItem label="Full screen" hint="F" onPick={pick(() => onLook({ fullscreen: true }))} /> : null}
      {rule}
      <PvItem label="Larger notes" hint="+" onPick={() => props.onResize(1)} />
      <PvItem label="Smaller notes" hint="−" onPick={() => props.onResize(-1)} />
      <PvItem label="Notes scroll by themselves" hint="D" checked={scrolling} onPick={pick(props.onScrolling)} />
      {rule}
      {props.onRehearse ? <PvItem label="Rehearse" onPick={pick(props.onRehearse)} /> : null}
      <PvItem label="Layout" more onPick={() => setPage("layout")} />
      {onLook ? <PvItem label="Show options" more onPick={() => setPage("show")} /> : null}
      <PvItem label="Keys" hint="?" onPick={pick(props.onKeys)} />
      {props.onClose ? <PvItem label="Close this window" onPick={pick(props.onClose)} /> : null}
    </>
  );
  const panels = (
    <>
      {back}
      {rule}
      {PANELS.map(({ panel, label }) => (
        <PvItem key={panel} label={label} checked={layout.show[panel]} disabled={panel !== "clock" && isLastPanel(layout, panel)} onPick={() => controls.toggle(panel)} />
      ))}
      <PvItem label="Filmstrip" checked={layout.gallery} onPick={controls.toggleGallery} />
      <PvItem label="Next two clicks" checked={layout.then} onPick={controls.toggleThen} />
      {rule}
      {PRESETS.map(({ name, label }) => (
        <PvItem key={name} label={label} radio checked={layout.preset === name} onPick={() => controls.preset(name)} />
      ))}
      {rule}
      <PvItem label="Swap sides" checked={layout.swap} onPick={controls.toggleSwap} />
      <PvItem label="Reset layout" onPick={controls.reset} />
    </>
  );
  const show = (
    <>
      {back}
      {rule}
      <PvItem label="Hide the cursor" checked={look.cursor} onPick={ask({ cursor: !look.cursor })} />
      <PvItem label="Slide numbers" checked={look.numbers} onPick={ask({ numbers: !look.numbers })} />
      <PvItem label="Loop" checked={look.loop} onPick={ask({ loop: !look.loop })} />
      {rule}
      <PvItem label="Do not move on by itself" radio checked={look.auto === 0} onPick={ask({ auto: 0 })} />
      {WAITS.map((seconds) => (
        <PvItem key={seconds} label={`Move on every ${seconds} s`} radio checked={look.auto === seconds} onPick={ask({ auto: seconds })} />
      ))}
    </>
  );

  return (
    <PvPopup
      label={page === "layout" ? "Layout" : page === "show" ? "Show options" : "More"}
      open={page !== null}
      setOpen={(on) => setPage(on ? "main" : null)}
      button={<PvIcon name="ellipsis" />}
      name="More"
      title="More"
      page={page ?? "main"}
    >
      {page === "layout" ? panels : page === "show" ? show : main}
    </PvPopup>
  );
}
