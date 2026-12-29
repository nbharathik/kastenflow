import { usePeek } from "../features/peek/store";
import { useWorkspace } from "../features/workspace/store";
import { goToPage } from "./parts";

/** Runs what was chosen in a box that closes with it (Ctrl+K, All views). As it closes, the box gives the keys back to where they
 * were: when that is the sidebar and something was opened in the pane, the page has them, as after a click. `opens`: it opens a
 * page or a view, also one that is in front already. */
export function withKeysToPage(run: () => void, opens: boolean): void {
  const before = useWorkspace.getState().layout;
  run();
  requestAnimationFrame(() => {
    const went = opens || useWorkspace.getState().layout !== before;
    // Beside a peek the list keeps them: its arrows take the peek along. A name being typed in the sidebar keeps them too.
    if (went && usePeek.getState().peek === null && document.activeElement?.matches('nav[aria-label="Sidebar"] :not(input, textarea)')) goToPage(false);
  });
}
