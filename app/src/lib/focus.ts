// Who may take the focus. A view that comes back puts the cursor where it
// was, and must not take it from someone who types or moves by keys elsewhere.

/** Whether nobody would miss the focus: nothing has it, or only what was just clicked (a tab, a row of the sidebar, a button), or the box of an opened page has it for want of anything better (shell/page-focus.ts). */
export function focusIsFree(): boolean {
  const held = document.activeElement;
  if (!held || held === document.body || held.hasAttribute("data-focus-rests")) return true;
  try {
    return !held.matches(":focus-visible");
  } catch {
    // A browser that does not know who moves by keys: the focus stays where it is.
    return false;
  }
}
