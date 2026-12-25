// Settings → Pages: how pages read, and where they open in this window.

import { useLocalVoices } from "../../../aloud/local-voices";
import { RATES, rateLabel } from "../../../aloud/state";
import { TEXT_CHOICES } from "../../page/text-size";
import { WidthControl } from "../../page/WidthControl";
import { LanguageRow } from "./LanguageRow";
import { usePrefs, type PageFont, type PropsFold } from "../../prefs";
import { OpeningSettings } from "./OpeningSettings";
import { SmartSettings } from "./SmartSettings";
import { Group, Row, resetOf, Segmented, Switch } from "./parts";

const PROPS: { id: PropsFold; label: string }[] = [
  { id: "shown", label: "Shown" },
  { id: "folded", label: "Folded" },
  { id: "auto", label: "Folded when more than 3" },
];

const FONTS: { id: PageFont; label: string }[] = [
  { id: "default", label: "Default" },
  { id: "serif", label: "Serif" },
  { id: "mono", label: "Mono" },
];

/** The size of page text; also in Appearance, among what is used most (with an icon there). */
export function TextSizeRow({ icon = false }: { icon?: boolean }) {
  const prefs = usePrefs();
  return (
    <Row id="pages.textSize" icon={icon ? "text" : undefined} {...resetOf(prefs.textSize, "normal", (textSize) => prefs.set({ textSize }))}>
      <Segmented label="Text size" value={prefs.textSize} options={TEXT_CHOICES.map(({ id, label }) => ({ id, label }))} onChange={(textSize) => prefs.set({ textSize })} />
    </Row>
  );
}

export function PageSettings() {
  const prefs = usePrefs();
  const voices = useLocalVoices((s) => s.any);
  return (
    <>
      <Group title="Reading" sub>
        <Row id="pages.font" {...resetOf(prefs.font, "default", (font) => prefs.set({ font }))}>
          <Segmented label="Font" value={prefs.font} options={FONTS} onChange={(font) => prefs.set({ font })} />
        </Row>
        <TextSizeRow />
        <Row id="pages.pageWidth" {...resetOf(prefs.pageWidth, "normal", (pageWidth) => prefs.set({ pageWidth }))}>
          <WidthControl value={prefs.pageWidth} onChange={(pageWidth) => prefs.set({ pageWidth })} />
        </Row>
        <Switch id="pages.spellcheck" usual checked={prefs.spellcheck} onChange={(v) => prefs.set({ spellcheck: v })} />
        <LanguageRow />
        <Row id="pages.propsFold" {...resetOf(prefs.propsFold, "folded", (propsFold) => prefs.set({ propsFold }))}>
          <Segmented label="Properties on pages" value={prefs.propsFold} options={PROPS} onChange={(propsFold) => prefs.set({ propsFold })} />
        </Row>
        <Switch id="pages.comeBack" usual checked={prefs.comeBack} onChange={(v) => prefs.set({ comeBack: v })} />
        {voices && (
          <Row id="pages.aloudRate" {...resetOf(prefs.aloudRate, 1, (aloudRate) => prefs.set({ aloudRate }))}>
            <Segmented label="Reading aloud, speed" value={String(prefs.aloudRate)} options={RATES.map((rate) => ({ id: String(rate), label: rateLabel(rate) }))} onChange={(rate) => prefs.set({ aloudRate: Number(rate) })} />
          </Row>
        )}
      </Group>
      <OpeningSettings />
      <SmartSettings />
    </>
  );
}
