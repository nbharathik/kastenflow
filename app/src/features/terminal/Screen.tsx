// A terminal on show: the element the registry keeps, put into this box, and
// what stands around it: the find bar, the menu, a question before a paste,
// and the line that says it ended.

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { PointMenu } from "../../shell/PointMenu";
import type { MenuEntry } from "../../shell/menu-types";
import { Button } from "../../ui/Button";
import { ConfirmDialog } from "../../ui/ConfirmDialog";
import { Kbd } from "../../ui/Kbd";
import { useDelayed } from "../../ui/useDelayed";
import { FindBar } from "./FindBar";
import { stepFont } from "./prefs";
import { attach, clear, copyPicked, fitNow, focusTerminal, paste, pasteClipboard, shownElsewhere, termOf } from "./registry";
import { isLive, type TerminalState } from "./store";

interface Props {
  terminal: TerminalState;
  onAgain(): void;
  /** It is on show in another pane already, and it is there only once. */
  onElsewhere(): void;
}

export function Screen({ terminal, onAgain, onElsewhere }: Props) {
  const { id, phase } = terminal;
  const box = useRef<HTMLDivElement>(null);
  const elsewhere = useRef(onElsewhere);
  elsewhere.current = onElsewhere;
  /** Goes up with each press of the find key, so that the field is ready again. */
  const [finding, setFinding] = useState(0);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const waiting = useDelayed(phase === "starting");

  // Hidden with its tab, the element goes out of the page and is put back when the tab is shown.
  useLayoutEffect(() => {
    if (shownElsewhere(id, box.current)) return elsewhere.current();
    return attach(id, box.current!, { find: () => setFinding((n) => n + 1), askPaste: setAsking, menu: setMenu });
  }, [id]);

  // One fit for each frame, however often the box changes.
  useEffect(() => {
    let frame = 0;
    const watch = new ResizeObserver(() => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        fitNow(id);
      });
    });
    watch.observe(box.current!);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [id]);

  const closeFind = () => {
    setFinding(0);
    focusTerminal(id);
  };
  const lines = asking?.trimEnd().split(/\r\n|\r|\n/).length ?? 0;

  return (
    <div className="kasten-term">
      {finding > 0 && <FindBar id={id} asked={finding} onClose={closeFind} />}
      <div ref={box} className="kasten-term-box" />
      {waiting && phase === "starting" && (
        <p role="status" className="kasten-term-wait">
          Starting…
        </p>
      )}
      {!isLive(terminal) && (
        <div className="kasten-term-line">
          <span>Ended</span>
          <Button size="sm" onClick={onAgain}>
            Start again
            <Kbd keys="↵" />
          </Button>
        </div>
      )}
      {menu && <PointMenu x={menu.x} y={menu.y} label="Terminal" items={menuItems(terminal, () => setFinding((n) => n + 1))} onClose={() => setMenu(null)} />}
      {asking !== null && (
        <ConfirmDialog
          title={lines === 1 ? "Paste and run it?" : `Paste ${lines} lines?`}
          confirm="Paste"
          onConfirm={() => {
            paste(id, asking, true);
            setAsking(null);
          }}
          onClose={() => setAsking(null)}
        >
          <p>The shell runs each line as it comes.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function menuItems(terminal: TerminalState, find: () => void): MenuEntry[] {
  const { id } = terminal;
  const live = isLive(terminal);
  return [
    { label: "Copy", disabled: !termOf(id)?.hasSelection(), onSelect: () => void copyPicked(id) },
    { label: "Paste", disabled: !live, onSelect: () => void pasteClipboard(id).then(() => focusTerminal(id)) },
    { label: "Select all", onSelect: () => termOf(id)?.selectAll() },
    "divider",
    { label: "Find", command: "terminal-find", onSelect: find },
    { label: "Clear", command: "terminal-clear", onSelect: () => clear(id) },
    "divider",
    {
      label: "Font size",
      submenu: [
        { label: "Larger", onSelect: () => stepFont(1) },
        { label: "Smaller", onSelect: () => stepFont(-1) },
        { label: "Usual", onSelect: () => stepFont(0) },
      ],
    },
  ];
}
