import type { Theme } from "@kasten-slides/wasm";
import { type JSX, useMemo } from "react";

import { editTheme } from "../../dialogs/theme-edit.ts";
import type { EditorSession } from "../../session/session.ts";
import { colorsLook } from "../../try-look/looks.ts";
import { useTryLook } from "../../try-look/useTryLook.tsx";
import { stopAt, walkOptions } from "../format/roving.ts";
import type { ThemeChoice } from "../format/themes.ts";
import { ThemeStrip } from "../format/ThemeStrip.tsx";
import { colorSets, hasColors } from "./color-sets.ts";

/** The quiet sets of colours the theme in use can have, under its card. The room is kept while they are worked out. */
export function ColorSets({ session, choices, own, theme, row }: { session: EditorSession; choices: readonly ThemeChoice[]; own: ThemeChoice; theme: Theme; row: number }): JSX.Element {
  const sets = useMemo(() => colorSets(choices, own), [choices, own]);
  const chosen = sets.findIndex((set) => hasColors(set, theme.colors));
  const label = (name: string) => `Colours of ${name}`;
  const tries = useTryLook(session, (name) => {
    const set = sets.find((s) => s.name === name);
    return set && !hasColors(set, theme.colors) ? colorsLook(`the colours of ${name}`, set.colors) : null;
  });
  return (
    <div className="ks-th-sets" style={{ gridRow: row }}>
      <div className="ks-th-setlist" role="listbox" aria-label="Colours" {...tries.list((event) => walkOptions(event, 3))}>
        {sets.map((set, i) => {
          const on = i === chosen;
          return (
            <button
              key={set.name}
              type="button"
              role="option"
              aria-selected={on}
              aria-label={label(set.name)}
              title={label(set.name)}
              tabIndex={stopAt(i, chosen)}
              className={`ks-btn ks-th-set${on ? " is-on" : ""}`}
              {...tries.option(set.name)}
              onClick={() => !on && editTheme(session, { colors: set.colors })}
            >
              <ThemeStrip colors={set.colors as Theme["colors"]} />
            </button>
          );
        })}
      </div>
      {tries.said}
    </div>
  );
}
