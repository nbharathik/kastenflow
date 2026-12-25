// What other apps shared, above the note box, until it is added or discarded.

import { useState, useSyncExternalStore } from "react";

import { shorten } from "../core/extract";
import { useApp } from "./context";
import { Button } from "./parts";

/** Enough to know it by; all of it is added. */
const SHOWN = 400;

export function SharedWithYou() {
  const { shared } = useApp();
  const things = useSyncExternalStore(shared.subscribe, shared.get);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  if (things.length === 0) return null;
  const act = async (work: () => Promise<boolean | void>) => {
    setBusy(true);
    setFailed((await work().catch(() => false)) === false);
    setBusy(false);
  };
  return (
    <section className="shared" aria-labelledby="shared-name">
      <h2 id="shared-name">Shared with you</h2>
      {things.map((thing) => (
        <div key={thing.key} className="shared-thing">
          <p>{shorten(thing.text, SHOWN)}</p>
          <div className="shared-buttons">
            <Button disabled={busy} onClick={() => void act(() => shared.add(thing))}>
              Add
            </Button>
            <Button disabled={busy} onClick={() => void act(() => shared.discard(thing))}>
              Discard
            </Button>
          </div>
        </div>
      ))}
      {failed && (
        <p className="field-error" role="alert">
          This could not be kept on your device. It is still here.
        </p>
      )}
    </section>
  );
}
