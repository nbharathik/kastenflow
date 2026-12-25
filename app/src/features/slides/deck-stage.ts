// Where the slide stands in the deck editor, so that a deck that is opening
// can show its slide in the very place it will have (DeckOpening.tsx). It is
// measured in the editor itself each time its window changes; for a deck not
// opened yet, the last one's place is taken.

/** The room round the slide's stage inside the editor, in pixels. */
export interface Stage {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The place in an editor nobody has changed: under its two rows, beside the filmstrip, above the notes. */
const USUAL: Stage = { left: 208, top: 85, right: 0, bottom: 112 };
const MOST = 40;

const stages = new Map<string, Stage>();
let last = USUAL;

export const stageOf = (deck: string): Stage => stages.get(deck) ?? last;

/** Measures the stage of the editor inside `host`, once it is laid out. */
export function noteStage(deck: string, host: HTMLElement | null): void {
  const stage = host?.querySelector(".ks-stage")?.getBoundingClientRect();
  if (!host || !stage || stage.width === 0) return;
  const box = host.getBoundingClientRect();
  last = { left: stage.left - box.left, top: stage.top - box.top, right: box.right - stage.right, bottom: box.bottom - stage.bottom };
  stages.delete(deck);
  stages.set(deck, last);
  while (stages.size > MOST) stages.delete(stages.keys().next().value as string);
}
