import { expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { snapAidsOf } from "../aids/snap-aids.ts";
import { MemoryHost } from "../memory-host.ts";
import { EditorSession } from "./session.ts";

it("a hidden grid is not snapped to, and comes back with the spacing it had", async () => {
  const session = new EditorSession(await newDeck("Talk"), new MemoryHost(), { saveDelay: 60_000 });
  const snapping = () => snapAidsOf(session.deck.present.guides).grid;
  session.aids.setShowGrid(true);
  expect(snapping()).toBe(48);
  session.aids.setGrid(24);
  session.aids.setShowGrid(false);
  expect(snapping()).toBe(0);
  session.aids.setShowGrid(true);
  expect(snapping()).toBe(24);
});
