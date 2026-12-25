// What to do with the pages picked in the sidebar: put them in a view or inside
// a page, move them to a project, tag them, put them on a whiteboard, or move
// them to the trash. It is the small one of the bars for picked pages, with
// the same panels and actions (features/pick/actions): one commit for all, and
// one notice with one Undo.

import { useEffect, useMemo, useRef } from "react";

import { asksBeforeTrash, counted } from "../../features/library/bulk";
import { actsOn } from "../../features/pick/actions/acts";
import { Panel } from "../../features/pick/actions/Panels";
import { TrashQuestion } from "../../features/pick/actions/TrashQuestion";
import { useBulk } from "../../features/pick/actions/use-bulk";
import { PutInView } from "../../features/pick/put-in-view";
import { useWorkspace } from "../../features/workspace/store";
import { noteAt } from "../../features/workspace/tree";
import type { NoteMeta } from "../../lib/vault/types";
import { PickAction, PickBar } from "../../ui/PickBar";
import { useListState, type ListKeys } from "../../ui/useListKeys";
import { pathOfRow } from "./open-row";

/** What the bar is asked for, by its buttons or by a key in the tree. */
export type PickedMenu = "view" | "page" | "move" | "board" | "tag" | "trash";

interface Props {
  keys: ListKeys;
  asking: PickedMenu | null;
  ask(menu: PickedMenu | null): void;
}

export function PickedBar(props: Props) {
  const picked = useListState(props.keys, (s) => s.picked);
  const notes = useWorkspace((s) => s.notes);
  // A page listed twice (in its project and among the Favourites) counts once; one that went meanwhile not at all.
  const chosen = useMemo(() => [...new Set([...picked].map(pathOfRow))].flatMap((path) => noteAt(notes, path) ?? []), [picked, notes]);
  return chosen.length > 0 ? <Bar {...props} chosen={chosen} /> : null;
}

function Bar({ keys, asking, ask, chosen }: Props & { chosen: NoteMeta[] }) {
  const bulk = useBulk("page");
  const { busy } = bulk;
  const bar = useRef<HTMLDivElement>(null);
  const paths = chosen.map((n) => n.path);
  const acts = actsOn(chosen, "page", bulk);
  const close = () => ask(null);
  const act = (work: () => Promise<boolean>) => {
    close();
    void work().then((worked) => worked && keys.clear());
  };
  const trash = () => act(acts.trash);
  const latest = useRef({ trash, ask, paths });
  latest.current = { trash, ask, paths };
  useEffect(() => {
    // Many pages, and a project, ask first; the rest go at once, with Undo.
    if (asking === "trash" && !asksBeforeTrash(latest.current.paths)) latest.current.trash();
  }, [asking]);
  // Letting go of everything also closes what was asked.
  useEffect(() => () => latest.current.ask(null), []);

  const button = (menu: Exclude<PickedMenu, "trash">) => ({ iconOnly: true, open: asking === menu, disabled: busy !== null, onPress: () => ask(asking === menu ? null : menu) });
  return (
    <div className="side-picked">
      <PickBar label="Picked pages" place="inline" bar={bar} count={chosen.length} says={busy ?? counted(paths, "page")} busy={busy !== null} onClear={keys.clear} clearLabel="Done picking">
        {PutInView && <PickAction icon="list-plus" label="Put in a view" {...button("view")} />}
        <PickAction icon="page-plus" label="Put inside a page" {...button("page")} />
        <PickAction icon="move-to" label="Move to a project (M)" {...button("move")} />
        <PickAction
          iconOnly
          icon="layers"
          label="Merge into a page"
          disabled={busy !== null}
          onPress={() => void import("../../features/workspace/page/merge-pages").then((m) => m.mergePages(paths)).then((done) => done && keys.clear())}
        />
        <PickAction icon="tag" label="Tag (T)" {...button("tag")} />
        <PickAction icon="board" label="Add to a whiteboard" {...button("board")} />
        <PickAction iconOnly icon="trash" label="Move to trash (Del)" disabled={busy !== null} onPress={() => ask("trash")} />
        {asking && asking !== "trash" && !busy && <Panel key={asking} menu={asking} rows={chosen} acts={acts} within={bar} onClose={close} act={act} onDone={() => (close(), keys.clear())} />}
      </PickBar>
      {asking === "trash" && !busy && asksBeforeTrash(paths) && <TrashQuestion paths={paths} noun="page" onConfirm={trash} onClose={close} />}
    </div>
  );
}
