// The LaTeX plugin's Settings section: build while typing, and how long to
// wait after the last key (300 to 2000 ms).

import { Group, resetOf, Row, Switch } from "../../features/workspace/views/settings/parts";
import { NumberBox } from "../../features/workspace/views/settings/NumberBox";
import { MAX_DELAY, MIN_DELAY, USUAL_DELAY, useLatexPrefs } from "./prefs";

export function LatexSection() {
  const prefs = useLatexPrefs();
  return (
    <Group title="LaTeX">
      <Switch id="latex.build" checked={prefs.autoBuild} usual onChange={(autoBuild) => prefs.set({ autoBuild })} />
      <Row id="latex.wait" {...resetOf(prefs.delayMs, USUAL_DELAY, (delayMs: number) => prefs.set({ delayMs }))}>
        <NumberBox label="Wait after typing, in milliseconds" value={prefs.delayMs} min={MIN_DELAY} max={MAX_DELAY} step={100} disabled={!prefs.autoBuild} onSave={(delayMs) => prefs.set({ delayMs })} />
      </Row>
    </Group>
  );
}
