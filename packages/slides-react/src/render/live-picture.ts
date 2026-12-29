// Where the living form of a picture comes in. A slide draws an animation as its still; whoever shows the slide alive (the show, the
// presenter's window, an editor that plays one in place) gives a component here, and it is drawn over the still, inside the picture's own
// box: its crop, mask, turn, place in the stack and step states are the picture's. Without one, and in every export, the still stands.

import type { Element, Theme } from "@kasten-slides/wasm";
import { type ComponentType, createContext } from "react";

export interface LivePictureProps {
  element: Extract<Element, { type: "image" }>;
  theme: Theme;
  /** The colour behind the slide, which the animation's own paper takes. */
  paper: string;
}

export const LivePicture = createContext<ComponentType<LivePictureProps> | null>(null);
