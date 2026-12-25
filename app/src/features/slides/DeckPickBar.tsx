import { useRef, useState } from "react";

import type { DeckInfo, VaultClient } from "../../lib/vault/types";
import { PickAction, PickBar } from "../../ui/PickBar";
import { type ListKeys, useListState } from "../../ui/useListKeys";
import { Picker } from "../library/Picker";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { type Done, duplicateDecks, moveDecks, openBeside, starDecks, tell, trashDecks } from "./deck-bulk";
import type { ProjectChoice } from "./deck-menu";

const NONE = "";
/** Room for each notice under the bar, so neither hides the other. */
const TOAST_ROOM = 44;

/** What can be done with the decks that are picked. `moving` is whether the list of projects is open: M opens it from the grid. */
export function DeckPickBar({ keys, byPath, projects, moving, onMoving }: { keys: ListKeys; byPath: ReadonlyMap<string, DeckInfo>; projects: readonly ProjectChoice[]; moving: boolean; onMoving(on: boolean): void }) {
  const { size: count } = useListState(keys, (s) => s.picked);
  const toasts = useWorkspace((s) => s.toasts.length);
  const favourites = usePrefs((s) => s.favourites);
  const bar = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const paths = count > 0 ? keys.subjects() : [];
  const starred = paths.length > 0 && paths.every((path) => favourites.includes(path));

  const run = async (verb: string, work: (client: VaultClient, decks: DeckInfo[], progress: (done: number, total: number) => void) => Promise<Done>) => {
    const { client, toast } = useWorkspace.getState();
    const decks = keys.subjects().flatMap((path) => byPath.get(path) ?? []);
    if (!client || busy || decks.length === 0) return;
    onMoving(false);
    setBusy(`${verb}…`);
    try {
      tell(await work(client, decks, (done, total) => total > 1 && setBusy(`${verb} ${done} of ${total}…`)));
      keys.clear();
    } catch (error) {
      // They stay picked, so that it can be tried again.
      toast(error instanceof Error ? error.message : String(error), "failed");
    } finally {
      setBusy(null);
    }
  };

  const places = [...projects.map(({ key, title }) => ({ key, label: title })), { key: NONE, label: "No project" }];
  const off = busy !== null;
  return (
    <PickBar label="Picked decks" bar={bar} count={count} says={busy ?? undefined} total={byPath.size} onPickAll={keys.pickAll} busy={off} lift={toasts * TOAST_ROOM} onClear={keys.clear}>
      <PickAction icon="split" label="Open beside" keys="Space" disabled={off} onPress={() => openBeside(paths)} />
      {projects.length > 0 && (
        <PickAction icon="move-to" label="Move to project" keys="M" open={moving} disabled={off} onPress={() => onMoving(!moving)}>
          {moving && (
            <Picker
              label="Move to project"
              placeholder="Find a project"
              options={places}
              onPick={(key) => void run("Moving", (client, decks, progress) => moveDecks(client, decks, key || null, places.find((place) => place.key === key)!.label, progress))}
              empty="No project is called that"
              within={bar}
              onClose={() => onMoving(false)}
            />
          )}
        </PickAction>
      )}
      <PickAction icon="copy" label="Duplicate" disabled={off} onPress={() => void run("Duplicating", duplicateDecks)} />
      <PickAction icon="star" label={starred ? "Remove from Favourites" : "Add to Favourites"} disabled={off} onPress={() => starDecks(paths)} />
      <PickAction icon="trash" label="Trash" keys="Del" danger disabled={off} onPress={() => void run("Trashing", trashDecks)} />
    </PickBar>
  );
}
