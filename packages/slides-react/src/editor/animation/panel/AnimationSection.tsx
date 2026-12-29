import type { JSX } from "react";

import { isAnimation } from "../../../animation/use.ts";
import { lazyPart } from "../../lazy.tsx";
import { PanelSection } from "../../panels/format/PanelSection.tsx";
import type { SectionProps } from "../../panels/format/types.ts";
import type { AnimationControlsProps } from "./AnimationControls.tsx";

/** What reads the file comes with the first animation that is picked. */
const { Part: Controls } = lazyPart<AnimationControlsProps>(() => import("./AnimationControls.tsx").then((module) => module.AnimationControls));

/** The format panel's section for a living animation: how it behaves on this slide, its steps and values, and the ways to its program. */
export function AnimationSection({ session, ui, elements, theme }: SectionProps): JSX.Element | null {
  const only = elements.length === 1 ? elements[0] : undefined;
  if (!isAnimation(only) || !session.host.animations) return null;
  return (
    <PanelSection id="animation" title="Animation">
      <Controls key={only.id} session={session} ui={ui} element={only} theme={theme} />
    </PanelSection>
  );
}
