import type { Command } from "../commands/types.ts";
import { selectedElements } from "../session/scope.ts";
import { addRest, offerShown } from "./rest.ts";
import { isBlock } from "./update.ts";

/** What was taken from a page, held against it; and what did not fit, put on a next slide. */
export const fromPageCommands: Command[] = [
  {
    id: "page.show-changes",
    label: "Compare with page…",
    icon: "file-text",
    enabled: (state, _ui, host) => {
      const [only, ...others] = selectedElements(state);
      const kind = only?.source?.kind;
      return host.readPage !== undefined && only !== undefined && others.length === 0 && (isBlock(only) || kind === "contents" || kind === "section");
    },
    run: ({ ui }) => ui.openDialog("page-changes"),
  },
  {
    id: "page.add-rest",
    label: "Put the rest on a next slide",
    icon: "file-text",
    run: ({ session }) => {
      if (!offerShown(session) || !addRest(session)) session.host.notify?.("Everything from the page is on the slide.");
    },
  },
];
