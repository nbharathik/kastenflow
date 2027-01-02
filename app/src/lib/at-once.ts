// What is drawn by the size it has: columns that fit, a label left out where
// it is narrow. A `ResizeObserver` tells of a new size after the window was
// laid out and before it is painted. What is set there is drawn there and
// then, so that the new size and what follows from it are one picture, and
// nothing is seen to jump a moment later.

import { flushSync } from "react-dom";

/** `read`, with what it sets drawn before the window is painted: `new ResizeObserver(atOnce(measure))`. */
export const atOnce =
  <A extends unknown[]>(read: (...args: A) => void) =>
  (...args: A): void =>
    flushSync(() => read(...args));
