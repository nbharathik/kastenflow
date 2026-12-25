// The files the tree lists beside pages: whiteboards, decks, and those that
// plugins own (diagrams, for one). A plugin's come and go with it, except
// that a file stays listed while its plugin is off: its row opens the tab
// that says what to turn on.

import { useEffect, useMemo, useReducer } from "react";

import { useBoards } from "../../features/boards/store";
import { useDecks } from "../../features/slides/store";
import { treeRows } from "../../plugins/contributions";
import { pluginOff, usePluginOff } from "../../plugins/off";
import { usePluginsVersion } from "../../plugins/registry";
import type { PluginTreeRows } from "../../plugins/types";
import { DIAGRAM_ROWS } from "./diagram-rows";
import type { FileList } from "./rows";

/** The rows of plugins that are off but whose files are still the person's. */
const WHILE_OFF: Record<string, PluginTreeRows> = { diagrams: DIAGRAM_ROWS };

/** The trees to draw now: the plugins that are on, then the files of those that are off. */
export const pluginTrees = (): PluginTreeRows[] => [...treeRows(), ...Object.entries(WHILE_OFF).flatMap(([id, tree]) => (pluginOff(id) ? [tree] : []))];

/** Every kind of file the tree lists, each with its files; the same array while none of them changed. */
export function useTreeFiles(): readonly FileList[] {
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const plugins = usePluginsVersion();
  const off = usePluginOff("diagrams");
  const [heard, hear] = useReducer((n: number) => n + 1, 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the registry is read again when what is on changes
  const trees = useMemo(pluginTrees, [plugins, off]);
  useEffect(() => {
    const stops = trees.map((tree) => tree.subscribe(hear));
    return () => stops.forEach((stop) => stop());
  }, [trees]);
  return useMemo(
    () => [
      { kind: "boards", icon: "board", noun: "whiteboard", files: boards },
      { kind: "decks", icon: "present", noun: "deck", files: decks },
      ...trees.map(({ kind, icon, noun, files }) => ({ kind, icon, noun, files: files() })),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a plugin's files are read again when it says that they changed
    [boards, decks, trees, heard],
  );
}
