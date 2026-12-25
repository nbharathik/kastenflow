// The "Move to" picker loads when it is asked for. A person who knows it
// presses its key and types on at once, so what is typed before it is there is
// held and given to its field, and no list behind it takes those keys as its own.

import { useLayoutEffect } from "react";

import { useShell } from "../lib/store";
import { later } from "../lib/later";
import { holdTyped } from "./held-typing";

const picker = later(() => import("../features/workspace/overlays/MovePicker").then((m) => m.MovePicker));

/** Loads the picker's code ahead of its first use. */
export const loadMovePicker = picker.fetch;

export function MovePicker({ path }: { path: string }) {
  const Picker = picker.useCode();
  return Picker ? <Picker path={path} /> : <MovePickerSoon />;
}

/** Stands in for the picker until it is there: letters and Backspace are kept
 * for its field, Escape gives up. Enter does nothing, as there is no list to choose from. */
export function MovePickerSoon() {
  useLayoutEffect(() => {
    const letGo = holdTyped(() => useShell.getState().setMoving(null));
    return letGo;
  }, []);
  return null;
}
