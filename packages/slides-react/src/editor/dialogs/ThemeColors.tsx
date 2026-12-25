import { type Theme, readableAccent } from "@kasten-slides/wasm";
import { type JSX, useState } from "react";

import { COLOR_TOKENS, type ColorToken, hexOf } from "../../theme/index.ts";
import { ColorButton } from "../panels/format/controls.tsx";
import type { EditorSession } from "../session/session.ts";
import { editTheme } from "./theme-edit.ts";

const NAMES: Record<ColorToken, string> = {
  text1: "Text 1",
  text2: "Text 2",
  bg1: "Background 1",
  bg2: "Background 2",
  accent1: "Accent 1",
  accent2: "Accent 2",
  accent3: "Accent 3",
  accent4: "Accent 4",
  accent5: "Accent 5",
  accent6: "Accent 6",
};

/** The one colour a design uses for what matters: links, figures, the point of a chart. A colour too pale to read as words is made a little stronger. */
export function AccentColor({ session, theme }: { session: EditorSession; theme: Theme }): JSX.Element {
  const [changed, setChanged] = useState(false);
  const pick = (picked: string | null) => {
    const wanted = picked === null ? null : hexOf(theme, picked);
    const hex = wanted === null ? undefined : readableAccent(theme.colors, wanted);
    if (hex === undefined) return;
    setChanged(hex.toLowerCase() !== wanted?.toLowerCase());
    if (hex.toLowerCase() !== theme.colors.accent1.toLowerCase()) editTheme(session, { colors: { accent1: hex } });
  };
  return (
    <div className="ks-dg-accent">
      <ColorButton first theme={theme} label="Accent colour" value={theme.colors.accent1} noneLabel="Keep this colour" onPick={pick} />
      <div>
        <span className="ks-sp-label">Accent colour</span>
        <p className="ks-sp-hint" role="status">
          {changed ? "Made a little stronger, so words in it can be read." : "For links, figures and the point of a chart. The rest stays quiet."}
        </p>
      </div>
    </div>
  );
}

/** The ten colours of the theme. Each opens the palette; what is picked is written as `#rrggbb`, which is all a theme holds. */
export function ThemeColors({ session, theme }: { session: EditorSession; theme: Theme }): JSX.Element {
  return (
    <div className="ks-dg-colors">
      {COLOR_TOKENS.map((token) => (
        <div key={token} className="ks-dg-color">
          <span className="ks-sp-label">{NAMES[token]}</span>
          <ColorButton
            theme={theme}
            label={NAMES[token]}
            value={theme.colors[token]}
            noneLabel="Keep this colour"
            onPick={(picked) => {
              // A theme colour picked from the palette stands for its own hex value here.
              const hex = picked === null ? null : hexOf(theme, picked);
              if (hex !== null && hex !== theme.colors[token].toLowerCase()) editTheme(session, { colors: { [token]: hex } });
            }}
          />
        </div>
      ))}
    </div>
  );
}
