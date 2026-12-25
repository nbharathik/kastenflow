// One schema for all the page editors of a window, so that a page read for one
// can be shown in any other: text sorted out ahead of a click, the last pages
// kept in memory, and the undo of a page that comes back. Each editor makes a
// schema of its own; the first one's is given to all. Its nodes go on asking
// that first editor for its settings, so it is never destroyed (pool.ts).

import { editorStateCtx, editorViewCtx, schemaCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { Node, Schema } from "@milkdown/kit/prose/model";
import { EditorState } from "@milkdown/kit/prose/state";
import type { SerializerState } from "@milkdown/kit/transformer";

let shared: Schema | null = null;
/** The editors whose pages are of the shared schema. */
const editors = new Set<Ctx>();

/** Whether `node` is the last block of a page that is open. */
function isLast(node: Node): boolean {
  for (const ctx of editors) {
    try {
      if (ctx.get(editorViewCtx).state?.doc.lastChild === node) return true;
    } catch {
      // Destroyed: its settings are gone.
      editors.delete(ctx);
    }
  }
  return false;
}

/** The empty line a page ends in is not written. The kit asks the view of the editor the schema came from which line that is, and with one
 * schema for all it can be the line of any of them. */
function knowsLastLines(schema: Schema): void {
  const { spec } = schema.nodes.paragraph!;
  const { runner } = spec.toMarkdown;
  spec.toMarkdown = {
    ...spec.toMarkdown,
    runner(state: SerializerState, node: Node) {
      if (node.childCount > 0 || !isLast(node)) return runner(state, node);
      state.openNode("paragraph");
      state.closeNode();
    },
  };
}

/** Call from `editor.config`: the schema made next is replaced by the shared one before anything reads it. */
export function shareSchema(ctx: Ctx): void {
  editors.add(ctx);
  const slice = ctx.use(schemaCtx);
  const off = slice.on((made) => {
    off();
    if (shared) return slice.set(shared);
    knowsLastLines(made);
    shared = made;
  });
}

/** A state with nothing in it and the plugins of `like`, for a new page in the editor of `ctx`. */
export function stateFor(ctx: Ctx, like: EditorState): EditorState {
  const state = EditorState.create({ schema: like.schema, plugins: [...like.plugins] });
  ctx.set(editorStateCtx, state);
  return state;
}
