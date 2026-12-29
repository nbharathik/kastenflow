// Choosing a starter (or a template of the person's own) for a smart page:
// the gallery with the smart pages alone, to start a new one or to pick what
// an ordinary page becomes. Loaded on demand.

import { openGallery } from "../gallery/open";
import type { AuthorBackend } from "./backend";
import { projectOfPath } from "../availability";
import { useWorkspace } from "../../workspace/store";
import { newSmartPage, turnIntoSmartPage } from "./flows";
import { STARTERS_TITLE, TURN_INTO_TITLE } from "./words";

export interface ChooseOptions {
  /** Turn this page into a smart page instead of making a new one. */
  turnInto?: string;
  /** The project a new one is made in; without it, the one the person is in. */
  project?: string;
  onDone?(): void;
  backend?: AuthorBackend;
}

/** Opens the gallery over the window; answers how to close it from outside. */
export function chooseStarter({ turnInto, project: asked, onDone, backend }: ChooseOptions = {}): () => void {
  const project = asked ?? projectOfPath(turnInto ?? useWorkspace.getState().place.path ?? "");
  return openGallery({
    title: turnInto ? TURN_INTO_TITLE : STARTERS_TITLE,
    verb: turnInto ? "Turn this page into it" : "Make the page",
    kinds: ["smart"],
    target: { project },
    backend,
    onPick: ({ id }) => {
      if (turnInto) void turnIntoSmartPage(turnInto, id, backend).then((done) => done && onDone?.());
      else void newSmartPage(id, backend, asked).then(() => onDone?.());
    },
  });
}
