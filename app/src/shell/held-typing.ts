// Keys typed at a field whose code is still loading.

let typed = "";

/** What was typed since `holdTyped`, once: it is the field's from then on. */
export function takeTyped(): string {
  const text = typed;
  typed = "";
  return text;
}

/** Keeps every key from the page behind and remembers the letters, until the
 * answer is called. Keys held with Ctrl or ⌘ are shortcuts and pass. */
export function holdTyped(onEscape: () => void): () => void {
  typed = "";
  const onKey = (event: KeyboardEvent) => {
    // AltGr says it is Ctrl+Alt on Windows, and types letters.
    const letter = event.key.length === 1 && (event.getModifierState("AltGraph") || !event.altKey);
    if ((event.ctrlKey || event.metaKey) && !event.getModifierState("AltGraph")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat && event.key !== "Backspace") return;
    if (event.key === "Escape") onEscape();
    else if (event.key === "Backspace") typed = [...typed].slice(0, -1).join("");
    else if (letter) typed += event.key;
  };
  window.addEventListener("keydown", onKey, true);
  return () => {
    window.removeEventListener("keydown", onKey, true);
    // The field takes its words as it is drawn, which is now; words nobody took are not kept for another one.
    queueMicrotask(takeTyped);
  };
}
