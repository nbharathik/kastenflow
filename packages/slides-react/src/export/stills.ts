// An animation is a picture with a program in it. A file that leaves the app as a picture carries only the picture: nobody who is
// handed slides expects the program and the numbers it was given in them.

import { isAnimationPath, stillOnly } from "@kasten-slides/animation/file";

/** The bytes of the picture at `path` as a file that is handed on may hold them. Throws for an animation that cannot be read. */
export function handedOn(path: string, bytes: Uint8Array): Uint8Array {
  return isAnimationPath(path) ? new TextEncoder().encode(stillOnly(new TextDecoder().decode(bytes))) : bytes;
}
