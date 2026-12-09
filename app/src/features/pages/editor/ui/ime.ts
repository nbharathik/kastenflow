// A key pressed while an input method (Chinese, Japanese, Korean and others)
// is composing text belongs to the input method: Enter confirms the candidate,
// the arrows choose between candidates, Escape drops the composition. A handler
// of keys must leave those alone, or Enter picks a menu item or ends a title
// when the person only meant to confirm a word.

/** Whether `event` is a key of an input method's composition. Some browsers report the end of a composition
 * with `isComposing` already false but the key code still 229, so both are checked. */
export function composing(event: Pick<KeyboardEvent, "isComposing" | "keyCode">): boolean {
  return event.isComposing || event.keyCode === 229;
}
