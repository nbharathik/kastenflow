// The frame's own page as one text. `frame.html` names its files and their order, `door.html` is the page around it; both are put
// together here from the files, and in the same way by the app, which serves the result under its own closed scheme.

import base from "../runner/base.js?raw";
import charts from "../runner/charts.js?raw";
import clock from "../runner/clock.js?raw";
import controls from "../runner/controls.js?raw";
import doorPage from "../runner/door.html?raw";
import door from "../runner/door.js?raw";
import engine from "../runner/engine.js?raw";
import css from "../runner/frame.css?raw";
import faults from "../runner/faults.js?raw";
import framePage from "../runner/frame.html?raw";
import keys from "../runner/keys.js?raw";
import look from "../runner/look.js?raw";
import moves from "../runner/moves.js?raw";
import names from "../runner/names.js?raw";
import paint from "../runner/paint.js?raw";
import people from "../runner/people.js?raw";
import place from "../runner/place.js?raw";
import runner from "../runner/runner.js?raw";
import seal from "../runner/seal.js?raw";
import shapes from "../runner/shapes.js?raw";
import story from "../runner/story.js?raw";
import text from "../runner/text.js?raw";
import things from "../runner/things.js?raw";

const FILES: Record<string, string> = { base, charts, clock, controls, door, engine, faults, keys, look, moves, names, paint, people, place, runner, seal, shapes, story, text, things };

/** A script inside HTML must not hold the words that would end it. */
const inScript = (code: string): string => code.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
const withFiles = (page: string): string =>
  page
    .replace(/<link rel="stylesheet" href="frame\.css" \/>/, () => `<style>${css}</style>`)
    .replace(/(<script nonce="\{nonce\}") src="(\w+)\.js"><\/script>/g, (_, tag: string, name: string) => `${tag}>${inScript(FILES[name]!)}</script>`);
/** Data in a script element: no `<` is left that could end it. */
const asData = (value: unknown): string => JSON.stringify(value).replace(/</g, "\\u003c");

/** The word the policy of both pages asks of every script: a new one each time, so no program can have it written into itself. */
const newNonce = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

let ready: string | null = null;
/** The page of the frame before it has its word (`{nonce}`) and its work (in the script element `job`): for a page that holds many frames,
 * keeps this text once and fills in the rest itself, as `runnerPage` does. */
export const runnerText = (): string => (ready ??= withFiles(doorPage).replace('<script id="page" type="application/json">', (tag) => tag + asData(withFiles(framePage))));
/** The page of the frame: the outer page, with the inner one written into it, and with its own work when it stands alone. */
export function runnerPage(job?: unknown): string {
  const page = runnerText().replaceAll("{nonce}", newNonce());
  return job === undefined ? page : page.replace('<script id="job" type="application/json">', (tag) => tag + asData(job));
}
