// The slide as others may see it: without colour, with a common colour blindness, on a pale projector, from the back of the room. Each is
// a look on the canvas and nothing else: the deck, the show, the thumbnails and what is exported stay as they are.

export type SeeAs = "greyscale" | "red-green" | "pale" | "back-row";

export const LOOKS: readonly { look: SeeAs; name: string; /** Said once, when it is switched on. */ said: string }[] = [
  { look: "greyscale", name: "Greyscale", said: "The slide is shown in greyscale" },
  { look: "red-green", name: "Red-green colour blindness", said: "The slide is shown as with red-green colour blindness" },
  { look: "pale", name: "Pale projector", said: "The slide is shown as on a pale projector" },
  { look: "back-row", name: "From the back row", said: "The slide is shown as small as from the back row" },
];

/** How wide a slide looks from the back row, in pixels: a screen 2 m wide seen from 15 m is as wide as 8 cm on a desk 60 cm away. */
const BACK_ROW_WIDTH = 300;

export const backRowZoom = (slideWidth: number): number => BACK_ROW_WIDTH / slideWidth;

/** Deuteranopia, the most common red-green blindness, as a matrix on linear light (Machado, Oliveira and Fernandes, 2009). */
export const RED_GREEN_MATRIX = "0.367 0.861 -0.228 0 0  0.280 0.673 0.047 0 0  -0.012 0.043 0.969 0 0  0 0 0 1 0";

/** The CSS filter of a look, where it has one; `matrix` is the id of the red-green filter in the page. */
export function filterOf(look: SeeAs | null, matrix: string): string | undefined {
  if (look === "greyscale") return "grayscale(1)";
  if (look === "red-green") return `url(#${matrix})`;
  // Daylight on the screen: black is grey, and white is no brighter than before.
  if (look === "pale") return "contrast(0.6) brightness(1.25)";
  return undefined;
}
