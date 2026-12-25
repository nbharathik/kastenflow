// Settings → Appearance → Easy to read: contrast, room between lines and
// letters, underlined links and larger buttons, with a line of text that
// shows what they do.

import { EASY_READ, type Contrast, type Spacing } from "../../easy-read";
import { usePrefs } from "../../prefs";
import { Extra, Group, resetOf, Row, Segmented, Switch } from "./parts";

const CONTRASTS: { id: Contrast; label: string }[] = [
  { id: "system", label: "System" },
  { id: "standard", label: "Standard" },
  { id: "more", label: "More" },
];

const SPACINGS: { id: Spacing; label: string }[] = [
  { id: "normal", label: "Normal" },
  { id: "more", label: "More" },
  { id: "most", label: "Most" },
];

export function EasyToRead() {
  const prefs = usePrefs();
  return (
    <Group title="Easy to read" sub>
      <Row id="appearance.contrast" {...resetOf(prefs.contrast, EASY_READ.contrast, (contrast) => prefs.set({ contrast }))}>
        <Segmented label="Contrast" value={prefs.contrast} options={CONTRASTS} onChange={(contrast) => prefs.set({ contrast })} />
      </Row>
      <Row id="appearance.lineSpacing" {...resetOf(prefs.lineSpacing, EASY_READ.lineSpacing, (lineSpacing) => prefs.set({ lineSpacing }))}>
        <Segmented label="Space between lines" value={prefs.lineSpacing} options={SPACINGS} onChange={(lineSpacing) => prefs.set({ lineSpacing })} />
      </Row>
      <Row id="appearance.letterSpacing" {...resetOf(prefs.letterSpacing, EASY_READ.letterSpacing, (letterSpacing) => prefs.set({ letterSpacing }))}>
        <Segmented label="Space between letters" value={prefs.letterSpacing} options={SPACINGS} onChange={(letterSpacing) => prefs.set({ letterSpacing })} />
      </Row>
      <Switch id="appearance.underline" usual={false} checked={prefs.underlineLinks} onChange={(underlineLinks) => prefs.set({ underlineLinks })} />
      <Switch id="appearance.roomyButtons" usual={false} checked={prefs.roomyButtons} onChange={(roomyButtons) => prefs.set({ roomyButtons })} />
      <Extra>
        <p className="kasten-set-sample" aria-label="Sample text">
          This is how text in your pages looks. A good note says one thing well, and <span className="kasten-set-sample-link">links to the next one</span>, so a thought from last spring finds the one you had this morning.
        </p>
      </Extra>
    </Group>
  );
}
