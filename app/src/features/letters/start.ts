// The key that puts letters on everything. The letters themselves load with
// the first press; what is typed until then waits for them.

type Letters = typeof import("./letters");

let letters: Letters | null = null;
let waiting = false;

/** Shows the letters, or takes them away when they are there. */
export function toggleLetters(): void {
  if (letters) return letters.toggle();
  if (waiting) return;
  waiting = true;
  const typed: KeyboardEvent[] = [];
  const hold = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) typed.push(event);
  };
  window.addEventListener("keydown", hold, true);
  import("./letters")
    .then((loaded) => {
      letters = loaded;
      loaded.toggle();
      typed.forEach(loaded.take);
    })
    .catch((error: unknown) => console.error("The letters did not load", error))
    .finally(() => {
      waiting = false;
      window.removeEventListener("keydown", hold, true);
    });
}

/** From the palette or a menu, which goes first: the letters are for what is under it. */
export const lettersAfterThis = (): void => void setTimeout(toggleLetters, 60);
