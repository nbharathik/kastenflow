// Every way from a page to the AI: the "/" menu, the toolbar and the
// right-click menu. They open the window's one chat with the page, the text
// and the way back into it. A page in a window of its own has no chat, so
// there the answer is written in a panel below the text (AiPanel.tsx).

import type { AskHere, Ask } from "../../../chat/asked/ask";
import { catchTyping } from "../../../chat/focus";
import type { ActionCatalog, AiAction } from "../../../chat/types";
import { inOwnWindow } from "../../../workspace/own-window";
import { openAi } from "./ai";
import { editorOfView } from "./live";
import type { EditorView } from "@milkdown/kit/prose/view";

/** Asks from the cursor; false where the editor cannot. */
export function askFromCursor(view: EditorView, ask: AskHere): boolean {
  if (inOwnWindow) return ask.kind === "action" ? openAi(view, "ask", ask.action.slug) : openAi(view, ask.kind);
  const editor = editorOfView(view);
  if (!editor) return false;
  void import("../../../chat/asked/ask").then((m) => m.askHere(editor, ask));
  // After the menu that asked has given the page its cursor back: what is typed next is the question.
  if (ask.kind === "ask") queueMicrotask(catchTyping);
  return true;
}

/** Asks about the selected text; false with none. */
export function askAboutSelection(view: EditorView, ask: Ask): boolean {
  if (view.state.selection.empty) return false;
  if (inOwnWindow) return openAi(view, ask.kind === "explain" ? "explain" : "ask", ask.kind === "action" ? ask.action.slug : undefined);
  const editor = editorOfView(view);
  if (editor) void import("../../../chat/asked/ask").then((m) => m.askSelection(editor, ask));
  return Boolean(editor);
}

/** The AI actions the vault and the app have; none when they cannot be read. */
export async function actionCatalog(): Promise<ActionCatalog> {
  try {
    const { useChat } = await import("../../../chat/store");
    return await useChat.getState().ensure().aiActions();
  } catch {
    return { actions: [], problems: [] };
  }
}

/** What the editor has to give an action. */
export interface Have {
  selection: boolean;
  project: boolean;
}

/** Whether the editor can run `action` with `have`. */
export function runnable(action: AiAction, have: Have): boolean {
  if (!action.where.includes("editor")) return false;
  const missing: readonly string[] = ["sources", "pdf", "highlights", ...(have.selection ? [] : ["selection"]), ...(have.project ? [] : ["project"])];
  return !action.needs.some((need) => missing.includes(need));
}
