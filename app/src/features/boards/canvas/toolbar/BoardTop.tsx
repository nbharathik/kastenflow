// What is done with a whole board: Present, and all the rest in "more" (find,
// focus mode, layout, an AI brainstorm, its name and copies of it, its keys
// and settings). An open board gives them to the row above it
// (shell/pane-bar.ts), so its one name and its one "…" are where every view
// has them. A board inside a page has no such row: it keeps a small "More" in
// its own corner, and the page's header presents it.

import { lazy, Suspense, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";

import { Menu, type MenuEntry } from "../../../../shell/Menu";
import { openInEntry } from "../../../../shell/open-menu";
import { usePaneBar } from "../../../../shell/pane-bar";
import { Icon, type IconName } from "../../../../ui/Icon";
import type { NoteMeta } from "../../../../lib/vault/types";
import { useHiddenFromAi } from "../../../hidden-from-ai/store";
import { usePrefs } from "../../../workspace/prefs";
import { useWorkspace } from "../../../workspace/store";
import { openSettingsAt } from "../../../workspace/views/settings/jump";
import { boardRows, trashRow } from "../../board-items";
import { BrainstormForm } from "../../brainstorm/BrainstormForm";
import { useBrainstorms } from "../../brainstorm/run";
import { askBoardTitle, askTemplateTitle } from "../../rename-request";
import { useBoard, useBoardState } from "../context";
import type { BoardController } from "../state/controller";
import { copyOutline } from "../state/export";
import { layout } from "../state/gestures";
import { projectOf } from "../state/making";
import { openExport, usePictureDialog } from "../state/picture/open";
import { present } from "../state/present";
import { closeOnEscape, useDismiss } from "./dismiss";
import { LAYOUTS } from "./LayoutMenu";

const PictureDialog = lazy(() => import("./PictureDialog"));

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

/** In the row while ideas are on their way. */
const THINKING = (
  <span role="status" className="mr-1 whitespace-nowrap text-12 text-muted">
    Brainstorming…
  </span>
);

interface Deeds {
  onFind(): void;
  onHelp(): void;
  onFocus(): void;
  /** Gives the keys back to the board. */
  toBoard(): void;
}

interface Props extends Deeds {
  /** Shown inside a page. */
  embedded?: boolean;
  /** Its sections are being shown, and nothing else is. */
  presenting: boolean;
}

/** The rows of "more". `on` says what they do at the time of the press. */
function rowsOf(board: BoardController, on: () => Deeds & { storm(): void }, { title, notes, thinking, embedded }: { title: string; notes: readonly NoteMeta[]; thinking: boolean; embedded: boolean }): MenuEntry[] {
  // The board has the keys again before anything is done, so that Ctrl+Z after it is the board's.
  const run = (action: () => unknown) => () => {
    on().toBoard();
    void action();
  };
  const layouts = LAYOUTS.flatMap(({ title: heading, items }): MenuEntry[] => [{ heading }, ...items.map(({ kind, label, hint }) => ({ id: kind, label, title: hint, onSelect: run(() => layout(board, kind)) }))]);
  const copies: MenuEntry[] = [
    { label: "Save as a template…", icon: icon("template"), onSelect: run(() => askTemplateTitle(board.path, board.title)) },
    { label: "Save as a picture or PDF…", icon: icon("download"), onSelect: run(() => openExport(board)) },
    { label: "Copy as an outline", icon: icon("copy"), hint: "as Markdown", onSelect: run(() => copyOutline(board)) },
  ];
  return [
    ...(embedded ? [] : [openInEntry(board.path)]),
    { label: "Find on this board", icon: icon("search"), hint: "Ctrl+F", onSelect: run(() => on().onFind()) },
    { label: "Focus mode", icon: icon("expand"), hint: "\\", onSelect: run(() => on().onFocus()) },
    "divider",
    { label: "Layout", icon: icon("board"), submenu: layouts },
    { label: "Brainstorm with AI…", icon: icon("sparkle"), hint: thinking ? "thinking…" : undefined, onSelect: () => on().storm() },
    "divider",
    ...(embedded ? [{ label: "Rename…", icon: icon("edit"), onSelect: run(() => askBoardTitle(board.path, board.title)) }, ...copies] : boardRows({ path: board.path, title, project: projectOf(board.path) }, notes, { open: true, copies })),
    "divider",
    { label: "Board keys", icon: icon("keyboard"), hint: "?", onSelect: run(() => on().onHelp()) },
    { label: "Whiteboard settings", icon: icon("settings"), onSelect: run(() => openSettingsAt({ group: "boards" })) },
    ...(embedded ? [] : [{ foot: [trashRow(board.path)] }]),
  ];
}

export function BoardTop({ embedded = false, presenting, ...deeds }: Props) {
  const board = useBoard();
  const title = useBoardState((s) => s.doc.title);
  const notes = useWorkspace((s) => s.notes);
  // The row to hide it says how it stands.
  const hidden = useHiddenFromAi(board.path);
  const thinking = useBrainstorms((s) => Boolean(s.running[board.path]));
  const drawing = usePictureDialog((s) => s.asked?.board === board);
  const [storming, setStorming] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setStorming(false), []);
  useDismiss(storming, form, close);
  const latest = useRef({ ...deeds, storm: () => setStorming(true) });
  useLayoutEffect(() => {
    latest.current = { ...latest.current, ...deeds };
  });
  const more = useMemo(() => rowsOf(board, () => latest.current, { title, notes, thinking, embedded }), [board, title, notes, hidden, thinking, embedded]);

  /** The form is done: the keys go back to the board, unless they are somewhere else by now. */
  const stormed = () => {
    const active = document.activeElement;
    if (!active || active === document.body || form.current?.contains(active)) deeds.toBoard();
    close();
  };
  if (presenting) return embedded ? null : <InRow more={more} thinking={thinking} away />;
  return (
    <>
      {embedded ? <Corner more={more} thinking={thinking} /> : <InRow more={more} thinking={thinking} />}
      {storming && (
        <div ref={form} role="dialog" aria-label="Brainstorm on this board" className="kasten-pop kasten-corner" onKeyDown={closeOnEscape(true, stormed)}>
          <BrainstormForm onClose={stormed} />
        </div>
      )}
      {drawing && (
        <Suspense fallback={null}>
          <PictureDialog board={board} />
        </Suspense>
      )}
    </>
  );
}

interface TopProps {
  more: MenuEntry[];
  thinking: boolean;
}

/** In the row above the board; a board with none, such as a test's, has them in its corner. `away`: nothing of it shows for now. */
function InRow({ more, thinking, away = false }: TopProps & { away?: boolean }) {
  const board = useBoard();
  const letters = usePrefs((s) => s.singleKeys);
  const onPresent = () => present(board);
  const inRow = usePaneBar({ actions: [{ id: "present", label: "Present", icon: "present", keys: letters ? "P" : undefined, onSelect: onPresent }], more, aside: thinking ? THINKING : undefined });
  return inRow || away ? null : <Corner more={more} thinking={thinking} onPresent={onPresent} />;
}

function Corner({ more, thinking, onPresent }: TopProps & { onPresent?: () => void }) {
  return (
    <div className="kasten-chrome kasten-actions" role="toolbar" aria-label="Whiteboard actions" data-busy={thinking || undefined}>
      {onPresent && (
        <button type="button" className="kasten-tool" aria-label="Present" title="Present (P)" onClick={onPresent}>
          {icon("present")}
        </button>
      )}
      <Menu label="More" items={more} buttonClass="kasten-tool">
        {icon("more")}
      </Menu>
    </div>
  );
}
