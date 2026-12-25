// The person's voice as the exported web page carries it: each slide's sound once, as a data URL.

import type { Plan } from "../present/plan.ts";
import { type VoiceHost, soundType } from "../voice/voice.ts";
import { dataUrl } from "./html-assets.ts";
import { type ExportJob, eachOf } from "./job.ts";

export interface PageSounds {
  /** By a slide's id: which of the sounds it has, how long that is and when its clicks came. */
  slides: Record<string, { at: number; ms: number; clicks: number[] }>;
  /** Each a data URL written as JSON. */
  sounds: Blob[];
  /** How many slides have none. */
  quiet: number;
}

/** The sounds of the slides the page goes through by itself (a backup slide is not one); null when none of them has one. */
export async function readVoice(host: VoiceHost, deck: string, plan: Plan, job: ExportJob, weigh: (bytes: number) => void): Promise<PageSounds | null> {
  const takes = await host.list(deck);
  const shown = plan.columns.flatMap((column) => column.slides.slice(0, 1).map((slide) => slide.id));
  const said = shown.filter((id) => takes[id]);
  if (said.length === 0) return null;
  const made: PageSounds = { slides: {}, sounds: [], quiet: shown.length - said.length };
  await eachOf(said, "Reading your voice", async (id) => {
    const bytes = new Uint8Array(await (await host.sound(deck, id)).arrayBuffer());
    const url = dataUrl(bytes, soundType(bytes));
    weigh(url.length);
    const take = takes[id];
    made.slides[id] = { at: made.sounds.push(new Blob([`"${url}"`])) - 1, ms: take?.ms ?? 0, clicks: take?.clicks ?? [] };
  }, job);
  return made;
}
