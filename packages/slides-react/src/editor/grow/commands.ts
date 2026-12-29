import type { Command, CommandContext } from "../commands/types.ts";
import type { EditorState } from "../session/types.ts";
import { addItem, removeItem } from "./change.ts";
import { pickedPart } from "./part.ts";

/** Without the session to ask, something picked is enough to offer it: doing it asks again. */
const mayBe = (state: EditorState): boolean => state.selection.length === 1 || state.inside.length > 0;

const allowed = (state: EditorState, context: CommandContext | undefined, may: "end" | "canRemove"): boolean => mayBe(state) && (!context || Boolean(pickedPart(context.session)?.parts[may]));

export const growCommands: Command[] = [
  {
    id: "part.add-item",
    label: "Add an item",
    icon: "plus",
    // With Option held a Mac types another character on these keys.
    keys: ["Mod+Alt+=", "Mod+Alt+≠"],
    enabled: (state, _ui, _host, context) => allowed(state, context, "end"),
    run: ({ session, ui }) => addItem(session, ui),
  },
  {
    id: "part.remove-item",
    label: "Remove this item",
    icon: "minus",
    keys: ["Mod+Alt+-", "Mod+Alt+–"],
    enabled: (state, _ui, _host, context) => allowed(state, context, "canRemove"),
    run: ({ session, ui }) => removeItem(session, ui),
  },
];
