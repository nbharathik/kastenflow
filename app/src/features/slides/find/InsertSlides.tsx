import { type KeyboardEvent, useRef, useState } from "react";

import { Modal } from "../../../ui/Modal";
import { lastLook, rememberLook } from "./copy-look";
import { FoundSlides } from "./FoundSlides";
import { useInsertSlides } from "./insert-slides";
import { insertKept } from "./keep-acts";
import type { SlideRef } from "./slide-ref";
import { setTray } from "./tray";

/** Finding slides in the other decks for the one that is open. The words stay for the next time it is opened. */
let lastQuery = "";

export default function InsertSlides({ into }: { into: { path: string; after: string } }) {
  const [query, setQuery] = useState(lastQuery);
  const [look, setLook] = useState(lastLook);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { close } = useInsertSlides.getState();
  const insert = async (refs: SlideRef[]) => {
    if (busy || refs.length === 0) return;
    setBusy(true);
    if (await insertKept(refs, into.path, into.after, look)) {
      setTray("insert", []);
      close();
    } else setBusy(false);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    box.current?.querySelector<HTMLElement>('[role="grid"], .ui-list')?.focus();
  };
  return (
    <Modal label="Slides from another deck" onClose={close} className="flex h-[min(820px,90vh)] w-[min(1080px,94vw)] flex-col p-5">
      <h2 className="text-16 font-semibold">Slides from another deck</h2>
      <input
        autoFocus
        type="search"
        aria-label="Find slides"
        placeholder="Find slides by their words"
        value={query}
        onChange={(event) => setQuery((lastQuery = event.target.value))}
        onKeyDown={onKeyDown}
        className="ui-field mt-3 w-full"
      />
      <div ref={box} aria-busy={busy} className="mt-3 min-h-0 flex-1 overflow-auto">
        <FoundSlides query={query} except={into.path} onPick={(refs) => void insert(refs)} />
      </div>
      <label className="mt-3 flex items-center gap-2 text-13">
        <input
          type="checkbox"
          checked={look === "own"}
          onChange={(event) => {
            const next = event.target.checked ? "own" : "deck";
            setLook(next);
            rememberLook(next);
          }}
          className="size-3.5 accent-[var(--color-accent)]"
        />
        Keep the look they have in their own deck
      </label>
    </Modal>
  );
}
