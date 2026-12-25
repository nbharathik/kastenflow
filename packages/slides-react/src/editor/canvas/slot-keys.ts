// The keys that go from one box of a slide to the next while writing, so a slide is written without the mouse: Tab and Shift+Tab outside a
// list, and Enter in the title, which goes to the text under it. In a list Tab indents the item (Alt+Shift+Right does everywhere), and
// Shift+Enter breaks a line in a title. Undo in a box with nothing in it is the slide's. In a box for code Tab writes spaces, and nothing typed there is corrected.

import type { Element } from "@kasten-slides/wasm";

import type { BoxKeys, TextEditorProps } from "../../text/index.ts";
import { layoutOf, placeholderOf } from "../../theme/index.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";

/** What Tab writes in code. */
const CODE_INDENT = "    ";
/** The layout a slide with a title alone gets when its writer goes on from the title to the text. */
const TITLE_AND_BODY = "title-body";

const CODE_PREFS = { autoLists: false, autoLinks: false, autocorrect: false, smartQuotes: false };

/** Whether the element is words in a slot for code. */
export const isCodeText = (session: EditorSession, element: Element): boolean => element.type === "text" && placeholderOf(session.deck.theme, session.slide.layout, element)?.style === "code";

/** Goes to an element of the slide: a text box is opened with the caret at its end, anything else is selected. */
function goTo(session: EditorSession, element: Element): void {
  // The words typed so far go in the deck first, so they are the step of undo before whatever comes next.
  session.commitOpen();
  if (element.type === "text") return session.startEditing(element.id);
  session.stopEditing();
  session.select([element.id]);
}

/** Tab: the next thing on the slide that is not locked, round to the first after the last. */
function step(session: EditorSession, id: string, back: boolean): boolean {
  const things = session.scope.filter((element) => !element.locked);
  const at = things.findIndex((element) => element.id === id);
  const next = things[(at + (back ? -1 : 1) + things.length) % things.length];
  if (at < 0 || !next || next.id === id) return false;
  goTo(session, next);
  return true;
}

/** Enter in the title: the first text slot that is not the title. A slide with nothing but its title gets a box for the text. */
function toText(session: EditorSession, id: string): boolean {
  const slot = () => session.scope.find((element) => element.id !== id && element.type === "text" && element.placeholder != null && element.placeholder !== "title" && !element.locked);
  let next = slot();
  if (!next && session.scope.length === 1 && session.state.inside.length === 0 && layoutOf(session.deck.theme, TITLE_AND_BODY)?.placeholders.some((p) => p.role === "body")) {
    session.commitOpen();
    session.run(() => session.core.apply("set_layout", { slide: session.state.slideId, layout: TITLE_AND_BODY }));
    next = slot();
  }
  if (!next) return false;
  goTo(session, next);
  return true;
}

/** What the text editor of the box with this id is given for the keys that leave it. */
export function slotProps(session: EditorSession, ui: EditorUi, element: Element): Pick<TextEditorProps, "boxKeys" | "prefs"> {
  const code = isCodeText(session, element);
  const boxKeys: BoxKeys = {
    tab: (back) => {
      if (!code || back) return step(session, element.id, back);
      ui.state.text?.insertText(CODE_INDENT);
      return true;
    },
    enter: () => element.type === "text" && element.placeholder === "title" && toText(session, element.id),
    // Enter in a title may have made this box: undo takes that back, and the box with it, as it would with the box closed.
    undo: () => {
      session.commitOpen();
      session.stopEditing();
      session.undo();
      return true;
    },
  };
  return code ? { boxKeys, prefs: () => CODE_PREFS } : { boxKeys };
}

