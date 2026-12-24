// What the app gives the frames animations run in: its own letters, which a sealed frame has no way to fetch.

import { type FrameFont, setFrameFonts } from "@kasten-slides/animation";

import greek from "../../assets/fonts/inter/inter-greek-wght-normal.woff2?url";
import latinExt from "../../assets/fonts/inter/inter-latin-ext-wght-normal.woff2?url";
import latin from "../../assets/fonts/inter/inter-latin-wght-normal.woff2?url";

const FILES: [url: string, range: string][] = [
  [latin, "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"],
  [latinExt, "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF"],
  [greek, "U+0370-0377,U+037A-037F,U+0384-038A,U+038C,U+038E-03A1,U+03A3-03FF"],
];

let done = false;
/** Called by whatever shows or draws an animation; the letters are fetched when the first frame needs them. */
export function setUpAnimations(): void {
  if (done) return;
  done = true;
  setFrameFonts(() =>
    Promise.all(
      FILES.map(async ([url, range]): Promise<FrameFont> => {
        const answer = await fetch(url);
        if (!answer.ok) throw new Error(`The font did not load (${answer.status}).`);
        return { family: "Inter", weight: "100 900", range, data: await answer.arrayBuffer() };
      }),
    ),
  );
}
