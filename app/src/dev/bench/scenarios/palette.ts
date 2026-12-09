// Typing "layout plan 12" into the palette, one key at a time: for each key,
// the time from the input to the rows being drawn.

import { useShell } from "../../../lib/store";
import { nextMark, onMark } from "../../../lib/trace";
import { sleep } from "../open-page";
import { environment, round, summarise, type Report, type Run } from "../report";

const QUERY = "layout plan 12";

async function findInput(): Promise<HTMLInputElement> {
  for (let i = 0; i < 50; i++) {
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Search"]');
    if (input) return input;
    await sleep(20);
  }
  throw new Error("The palette's search box did not appear");
}

export async function palette(): Promise<Report> {
  useShell.getState().setPalette(true);
  const input = await findInput();
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (!setValue) throw new Error("No native value setter");
  const runs: Run[] = [];
  const perKey: Record<string, number | null> = {};
  let keyAt = 0;
  const stop = onMark((name, _path, time) => {
    if (name === "palette:key") keyAt = time;
  });
  let value = "";
  for (const ch of QUERY) {
    value += ch;
    const drawn = nextMark("palette:drawn", { timeoutMs: 1000 }).then((t) => t, () => null);
    setValue.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    const at = await drawn;
    const ms = at === null ? null : round(at - keyAt);
    perKey[value] = ms;
    if (ms !== null) runs.push({ ms, marks: [] });
    await sleep(40);
  }
  stop();
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await sleep(100);
  if (useShell.getState().paletteOpen) useShell.getState().setPalette(false);
  return summarise("palette", environment(), runs, { perKey, keys: QUERY.length });
}
