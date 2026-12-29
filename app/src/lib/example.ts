// "Look around first": the example vault opens in this window, in memory.
// The choice belongs to the window (its session storage), so closing the app
// ends it, and nothing written there reaches a folder or the next window.

const KEY = "kasten.example";

/** Read once: the window starts again when the example opens or closes. */
const open = ((): boolean => {
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
})();

/** Whether this window shows the example vault. */
export const exampleOpen = (): boolean => open;

function restart(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(KEY, "1");
    else sessionStorage.removeItem(KEY);
  } catch {
    return;
  }
  location.reload();
}

/** Opens the example vault in this window. */
export const openExample = (): void => restart(true);
/** Leaves it, back to where a folder for one's own notes is chosen. */
export const leaveExample = (): void => restart(false);
