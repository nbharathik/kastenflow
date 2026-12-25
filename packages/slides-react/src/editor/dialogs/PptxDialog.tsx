import { type JSX, useState } from "react";

import type { AnimationsAs } from "../../export/animation-pictures.ts";
import { keepAnimations, keptAnimations } from "../exporting/animations-choice.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Segmented } from "../ui/Fields.tsx";
import type { DialogProps } from "./types.ts";
import "./dialogs.css";

const BECOMES: Record<AnimationsAs, string> = {
  still: "Each animation is one picture, in the colours of the deck.",
  steps: "A slide for each step of an animation, so you can click through it.",
  film: "Each animation plays as a film. Making the films can take a few minutes.",
};

/** Save a deck with living animations for PowerPoint, which cannot run them: what they become there. The answer is kept for the next time. */
export function PptxDialog({ ui, onClose }: DialogProps): JSX.Element {
  const [animations, setAnimations] = useState<AnimationsAs>(() => keptAnimations() ?? "still");
  const save = () => {
    keepAnimations(animations);
    onClose();
    ui.actions.exportAs?.("pptx", { animations });
  };
  return (
    <Dialog
      title="Save for PowerPoint"
      width={440}
      onClose={onClose}
      footer={
        <>
          <TextButton onClick={onClose}>Cancel</TextButton>
          <TextButton primary onClick={save} data-autofocus="" disabled={ui.actions.exportAs === undefined}>
            Save
          </TextButton>
        </>
      }
    >
      <div className="ks-dg-form">
        <div className="ks-dg-field">
          <span className="ks-dg-label">Animations</span>
          <Segmented<AnimationsAs>
            label="Animations"
            value={animations}
            options={[
              { value: "still", label: "Picture", title: "One picture of each animation" },
              { value: "steps", label: "One slide for each step", title: "A slide for each step of an animation" },
              { value: "film", label: "Film", title: "A film of each animation" },
            ]}
            onPick={setAnimations}
          />
        </div>
        <p className="ks-sp-hint">{BECOMES[animations]}</p>
      </div>
    </Dialog>
  );
}
