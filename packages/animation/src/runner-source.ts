// The frame's own page as one text, for places without the app's scheme: the browser preview, `slides dev` and an exported page put it
// in a `srcdoc` frame. The files are the ones the app serves, in the same order, with the same policy written in.

import base from "../runner/base.js?raw";
import charts from "../runner/charts.js?raw";
import clock from "../runner/clock.js?raw";
import engine from "../runner/engine.js?raw";
import css from "../runner/frame.css?raw";
import look from "../runner/look.js?raw";
import names from "../runner/names.js?raw";
import people from "../runner/people.js?raw";
import place from "../runner/place.js?raw";
import runner from "../runner/runner.js?raw";
import shapes from "../runner/shapes.js?raw";
import story from "../runner/story.js?raw";
import text from "../runner/text.js?raw";
import things from "../runner/things.js?raw";

/** The frame's scripts, in the order they are loaded. */
export const RUNNER_SCRIPTS: readonly string[] = [clock, base, things, shapes, text, place, story, people, charts, engine, look, names, runner];

/** Nothing from outside: no request, no picture but one that is handed in, no frame, no form. Only the scripts written in run. */
export const FRAME_POLICY =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; webrtc 'block'; frame-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'";

/** A script inside HTML must not hold the words that would end it. */
const inScript = (code: string): string => code.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");

let page: string | null = null;
/** The whole page of the frame. */
export function runnerPage(): string {
  page ??= `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${FRAME_POLICY}"><title>Animation</title><style>${css}</style>${RUNNER_SCRIPTS.slice(0, -1)
    .map((code) => `<script>${inScript(code)}</script>`)
    .join("")}</head><body><script>${inScript(runner)}</script></body></html>`;
  return page;
}
