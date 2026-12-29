import { Row, Slider } from "./controls.tsx";
import { PanelSection } from "./PanelSection.tsx";
import type { SectionProps } from "./types.ts";
import { agree } from "./values.ts";
import { styleEach } from "./write.ts";

/** How see-through the whole thing is, its words, fill and border together (a picture has this among its adjustments). */
export function OpacitySection({ session, elements }: SectionProps) {
  const opacity = agree(elements.map((element) => Math.round((element.style?.opacity ?? 1) * 100)), 100);
  return (
    <PanelSection id="opacity" title="Opacity">
      <Row label="All of it">
        <Slider label="Opacity" value={opacity} onCommit={(percent) => styleEach(session, elements, () => ({ opacity: percent >= 100 ? null : percent / 100 }))} />
      </Row>
    </PanelSection>
  );
}
