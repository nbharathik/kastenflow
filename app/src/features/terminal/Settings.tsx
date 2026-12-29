// Settings for terminals: how they look and start, and below it how agents
// in them are held (guard/Settings.tsx).

import { Group, resetOf, Row, Switch } from "../workspace/views/settings/parts";
import { GuardSettings } from "./guard/Settings";
import { FONT, useTerminalPrefs } from "./prefs";

const SIZES = Array.from({ length: FONT.max - FONT.min + 1 }, (_, i) => FONT.min + i);

export function TerminalSettings() {
  const { fontSize, screenReader, safe, set } = useTerminalPrefs();
  return (
    <>
      <Group title="Terminal">
        <Row id="terminal.fontSize" {...resetOf(fontSize, FONT.usual, (size: number) => set({ fontSize: size }))}>
          <select aria-label="Font size in terminals" className="ui-field kasten-set-select" value={fontSize} onChange={(event) => set({ fontSize: Number(event.target.value) })}>
            {SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </Row>
        <Switch id="terminal.screenReader" checked={screenReader} usual={false} onChange={(on) => set({ screenReader: on })} />
        <Switch id="terminal.copy" checked={safe} usual={false} onChange={(on) => set({ safe: on })} />
      </Group>
      <GuardSettings />
    </>
  );
}
