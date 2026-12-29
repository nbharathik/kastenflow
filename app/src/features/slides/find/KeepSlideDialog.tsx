import { keep } from "./keep-acts";
import { NameDialog } from "./NameDialog";
import type { SlideRef } from "./slide-ref";

/** "Keep for use again": the name a slide is found by among the kept ones, its title unless another is typed. */
export function KeepSlideDialog({ slide, onClose }: { slide: SlideRef; onClose(): void }) {
  return (
    <NameDialog title="Keep this slide for use again" name={slide.title || `Slide ${slide.number}`} act="Keep" onName={(name) => keep([slide], name)} onClose={onClose}>
      <p>A copy goes to the deck of kept slides, as it is now. Later changes here do not change it.</p>
    </NameDialog>
  );
}
