// What the Skills view has been asked to open: the form, the ready ones, or a
// page to choose. Asked from the view itself, the palette and a page's menu.

import { create } from "zustand";

import type { SkillKind } from "../../lib/vault/project-types";
import { useWorkspace } from "../workspace/store";

/** What the form starts with. */
export interface Start {
  title?: string;
  kind?: SkillKind;
  for?: string[];
  when?: string;
  body?: string;
}

export type SkillAsk = { what: "write"; start?: Start } | { what: "examples" } | { what: "page" } | { what: "ready"; id?: string };

interface SkillAskState {
  ask: SkillAsk | null;
  /** What is typed in the form and not added yet: kept while it is closed. */
  draft: Start;
}

export const useSkillAsk = create<SkillAskState>()(() => ({ ask: null, draft: {} }));

/** Opens a dialog of the Skills view, or closes it. A form that starts with something shows that in place of what was typed. */
export const askSkill = (ask: SkillAsk | null): void => useSkillAsk.setState(ask?.what === "write" && ask.start ? { ask, draft: ask.start } : { ask });

export const keepDraft = (draft: Start): void => useSkillAsk.setState({ draft });

/** From elsewhere in the window: goes to the view first. */
export function goAndAsk(ask: SkillAsk): void {
  useWorkspace.getState().go({ view: "skills" });
  askSkill(ask);
}
