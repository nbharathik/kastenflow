// The letters that may follow G, shown when the second one does not come at
// once. Loaded when it is first needed; plain elements, as it only shows.

import "./go-hint.css";

import { GO_KEYS, GO_NAMES } from "./go-keys";

/** Shows them; returns how to take them away. */
export function showGoHint(): () => void {
  const card = document.createElement("div");
  card.className = "kasten-go-hint";
  // The keys are read out as G is pressed (go-to.ts), not letter by letter.
  card.setAttribute("aria-hidden", "true");
  for (const [letter, id] of GO_KEYS) {
    const cap = document.createElement("kbd");
    cap.className = "ui-kbd";
    cap.textContent = letter;
    const row = document.createElement("span");
    row.append(cap, GO_NAMES[id]!);
    card.append(row);
  }
  document.body.append(card);
  return () => card.remove();
}
