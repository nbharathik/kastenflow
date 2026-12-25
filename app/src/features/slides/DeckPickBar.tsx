import { useRef, useState } from "react";

import type { DeckInfo, VaultClient } from "../../lib/vault/types";
import { FloatingMenu } from "../../shell/FloatingMenu";
import { byKeyboard } from "../../ui/last-input";
import { PickAction, PickBar } from "../../ui/PickBar";
import { type ListKeys, useListState } from "../../ui/useListKeys";
import { Picker } from "../library/Picker";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { copyDecks, type Done, duplicateDecks, moveDecks, openBeside, starDecks, tell, trashDecks } from "./deck-bulk";
import type { ExportFormat } from "./deck-export";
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
  const slot = useRef<HTMLSpanElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [exporting, setExporting] = useState<false | "pointer" | "keys">(false);
  /** Stops the export that runs. */
  const [stop, setStop] = useState<(() => void) | null>(null);
  const paths = count > 0 ? keys.subjects() : [];
  const starred = paths.length > 0 && paths.every((path) => favourites.includes(path));

  const run = async (verb: string, work: (client: VaultClient, decks: DeckInfo[], progress: (done: number, total: number) => void) => Promise<Done>) => {
    const { client, toast } = useWorkspace.getState();
    const decks = keys.subjects().flatMap((path) => byPath.get(path) ?? []);
    if (!client || busy || decks.length === 0) return;
    onMoving(false);
    setBusy(`${verb}…`);
    try {
      const done = await work(client, decks, (at, total) => total > 1 && setBusy(`${verb} ${at} of ${total}…`));
      tell(done);
      if (!done.unfinished) keys.clear();
    } catch (error) {
      // They stay picked, so that it can be tried again.
      toast(error instanceof Error ? error.message : String(error), "failed");
    } finally {
      setBusy(null);
    }
  };

  const save = async (format: ExportFormat) => {
    const job = new AbortController();
    setStop(() => () => job.abort());
    await run("Exporting", async (client, decks, progress) => (await import("./deck-export")).exportDecks(client, decks, format, { signal: job.signal, progress }));
    setStop(null);
  };

  const places = [...projects.map(({ key, title }) => ({ key, label: title })), { key: NONE, label: "No project" }];
  const off = busy !== null;
  return (
    <PickBar label="Picked decks" bar={bar} count={count} says={busy ?? undefined} total={byPath.size} onPickAll={keys.pickAll} busy={off} lift={toasts * TOAST_ROOM} onClear={keys.clear}>
      {stop && <PickAction icon="close" label="Cancel" onPress={stop} />}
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
      <span ref={slot} className="inline-flex">
        <PickAction icon="download" label="Export" open={exporting !== false} disabled={off} onPress={() => setExporting(exporting ? false : byKeyboard() ? "keys" : "pointer")}>
          {exporting && (
            <FloatingMenu
              label="Export the picked decks"
              items={[
                { label: "As PDF", onSelect: () => void save("pdf") },
                { label: "As PowerPoint", onSelect: () => void save("pptx") },
              ]}
              at="left"
              anchor={slot}
              firstFocused={exporting === "keys"}
              onClose={() => setExporting(false)}
            />
          )}
        </PickAction>
      </span>
      <PickAction icon="link" label={count === 1 ? "Copy link" : "Copy links"} disabled={off} onPress={() => void run("Copying", (_client, decks) => copyDecks(decks))} />
      <PickAction icon="copy" label="Duplicate" disabled={off} onPress={() => void run("Duplicating", duplicateDecks)} />
      <PickAction icon="star" label={starred ? "Remove from Favourites" : "Add to Favourites"} disabled={off} onPress={() => starDecks(paths)} />
      <PickAction icon="trash" label="Trash" keys="Del" danger disabled={off} onPress={() => void run("Trashing", trashDecks)} />
    </PickBar>
  );
}
