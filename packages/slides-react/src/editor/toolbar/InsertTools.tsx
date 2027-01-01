import type { JSX } from "react";

import { commandItem, groups, submenu } from "../menus/build.ts";
import { imageItems, insertGroupItems, lineItems } from "../menus/items-insert.tsx";
import type { CommandContext } from "../commands/index.ts";
import type { EditorSession } from "../session/session.ts";
import type { MenuItem } from "../ui/Menu.tsx";
import type { EditorUi } from "../ui-state.ts";
import { useEditorValue } from "../useEditor.ts";
import { Group } from "./Group.tsx";
import { ShapeMenu } from "./ShapeMenu.tsx";
import { CommandButton, MenuButton } from "./ToolButton.tsx";
import type { RowRoom } from "./slots.ts";

/** A diagram drawn by the host's own editor where it has one, and one written as text. */
const diagramItems = (ctx: CommandContext): MenuItem[] => [
  ...(ctx.session.host.pickDiagram ? [commandItem("insert.diagram", ctx)] : []),
  commandItem("insert.mermaid", ctx),
  ...["steps", "timeline"].map((kind) => commandItem(`insert.block.${kind}`, ctx)),
];

/** What else there is: every group of the Insert menu, the pointer and the lines, and the gallery that finds any of it by name. */
const moreItems = (ctx: CommandContext): MenuItem[] =>
  groups([submenu("more-lines", "Line", lineItems(ctx), "arrow-up-right")], insertGroupItems(ctx), [commandItem("insert.select", ctx), commandItem("insert.palette", ctx)]);

/** What goes on the slide, each with its word: the few things most slides are made of, and More for the rest. */
export function InsertTools({ session, ui, room }: { session: EditorSession; ui: EditorUi; room: RowRoom }): JSX.Element {
  const tool = useEditorValue(session, (state) => state.tool);
  const ctx = { session, ui };
  const lineTool = tool.startsWith("line:") || tool.startsWith("arrow:");
  return (
    <Group id="insert">
      {/* Puts a box in the middle of the free place at once, ready to type; it is no tool that stays in hand. */}
      <CommandButton id="insert.text-box" ctx={ctx} text="Text" />
      <MenuButton ui={ui} label="Picture" icon="image" text="Picture" items={() => imageItems(ctx)} />
      <ShapeMenu session={session} tool={tool} />
      {/* In a row with room for few, More has these too. */}
      {room === "few" ? null : (
        <>
          <CommandButton id="insert.icon" ctx={ctx} label="Icon" icon="smile" text="Icon" />
          <CommandButton id="insert.table" ctx={ctx} label="Table" text="Table" />
          <CommandButton id="insert.chart" ctx={ctx} label="Chart" text="Chart" />
          <MenuButton ui={ui} label="Diagram" icon="network" text="Diagram" items={() => diagramItems(ctx)} />
        </>
      )}
      <MenuButton ui={ui} label="More to insert" icon="plus" text="More" on={lineTool} items={() => moreItems(ctx)} />
    </Group>
  );
}
