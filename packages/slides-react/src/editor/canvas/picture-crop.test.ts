// Cropping a picture where the eye is: the command, the right click and a double click.

import { afterEach, describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { cropMode } from "../aids/crop-mode.ts";
import { COMMANDS, isEnabled, runCommand } from "../commands/index.ts";
import type { CommandContext } from "../commands/types.ts";
import { image, shape } from "../factory.ts";
import type { SlidesHost } from "../host.ts";
import { contextItems } from "../menus/context-items.ts";
import { EditorSession } from "../session/session.ts";
import { EditorUi } from "../ui-state.ts";
import { doubleClickAt } from "./double-click.ts";

const host: SlidesHost = { save: async () => ({ status: "saved" }), imageUrl: () => undefined, addImage: async (name) => `assets/${name}`, deliver: async () => {} };

async function open() {
  const session = new EditorSession(await newDeck("Talk"), host, { saveDelay: 10_000 });
  const context: CommandContext = { session, ui: new EditorUi() };
  const [picture] = session.elements.insert([image("assets/figure.png", { x: 100, y: 100, w: 200, h: 100 })]) as [string];
  return { session, context, picture };
}

const menuIds = (context: CommandContext) => contextItems("element", context).flatMap((item) => ("id" in item ? [item.id] : []));

afterEach(() => cropMode.set(null));

describe("cropping a picture", () => {
  it("starts from the command and the right-click menu, right after it is put on the slide", async () => {
    const { context, picture } = await open();
    expect(menuIds(context)).toContain("edit.crop");
    await runCommand("edit.crop", context);
    expect(cropMode.get()).toBe(picture);
  });

  it("starts from a double click on the picture", async () => {
    const { session, context, picture } = await open();
    session.select([]);
    doubleClickAt(session, context.ui, 1, { x: 150, y: 150 });
    expect(session.state.selection).toEqual([picture]);
    expect(cropMode.get()).toBe(picture);
  });

  it("is not offered for another element, several, or a locked picture", async () => {
    const { session, context, picture } = await open();
    const [box] = session.elements.insert([shape("rect", { x: 10, y: 10, w: 40, h: 40 })]) as [string];
    expect(isEnabled(COMMANDS.get("edit.crop")!, context)).toBe(false);
    expect(menuIds(context)).not.toContain("edit.crop");
    session.select([picture, box]);
    expect(isEnabled(COMMANDS.get("edit.crop")!, context)).toBe(false);
    session.elements.lock(true, [picture]);
    session.select([picture]);
    expect(isEnabled(COMMANDS.get("edit.crop")!, context)).toBe(false);
  });
});
