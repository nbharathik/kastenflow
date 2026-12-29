// A formula. The maths code and its fonts are large, so they are only fetched
// when a page has one; until then, and when a formula has a mistake, its TeX
// is shown.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { commandsText, onCommands } from "./maths";

let loading: Promise<typeof import("./katex")> | null = null;

export function Formula({ tex, display }: { tex: string; display: boolean }) {
  const place = useRef<HTMLSpanElement>(null);
  const [failed, setFailed] = useState(false);
  const [drawn, setDrawn] = useState(false);
  // The person's own commands may come after the page: the formula is then drawn again.
  const commands = useSyncExternalStore(onCommands, commandsText);
  useEffect(() => {
    let gone = false;
    loading ??= import("./katex").catch((error: unknown) => {
      // Offline before it was ever fetched: the next formula tries again.
      loading = null;
      throw error;
    });
    loading.then(
      ({ draw }) => {
        if (gone || !place.current) return;
        const good = draw(tex, place.current, display);
        setFailed(!good);
        setDrawn(good);
      },
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [tex, display, commands]);
  return (
    <span className={`math${display ? " display" : ""}`} tabIndex={display ? 0 : undefined}>
      <span ref={place} hidden={!drawn} />
      {!drawn && <code title={failed ? "This formula has a mistake in it" : undefined}>{tex}</code>}
    </span>
  );
}
