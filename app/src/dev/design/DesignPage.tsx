// The dev-only design-system page (open the dev server with `?design`): every
// token and every kit control on one page, in either theme and any accent.
// It reads what exists and defines nothing, and no production build has it.

import "./design.css";

import { lazy, Suspense, useMemo, useState } from "react";

import { Tooltips } from "../../ui/Tooltips";
import { FieldsSection, IconsSection } from "./IconsSection";
import { KitSection } from "./KitSection";
import { BarsSection } from "./BarsSection";
import { ListSection } from "./ListSection";
import { MenusSection } from "./MenusSection";
import { SideSection } from "./SideSection";
import { TokensSection } from "./TokensSection";
import { accentsIn, customProperties, liveStyleText } from "./read-tokens";

const WidgetsSection = lazy(() => import("./WidgetsSection").then((m) => ({ default: m.WidgetsSection })));

type Theme = "light" | "dark";

const DEFAULT_ACCENT = "blue";

export function DesignPage() {
  const css = useMemo(liveStyleText, []);
  const names = useMemo(() => customProperties(css), [css]);
  const accents = useMemo(() => [DEFAULT_ACCENT, ...accentsIn(css)], [css]);
  const root = document.documentElement;
  const [theme, setTheme] = useState<Theme>(root.dataset.theme === "dark" ? "dark" : "light");
  const [accent, setAccent] = useState(root.dataset.accent ?? DEFAULT_ACCENT);

  // Set on the page before the state, so the values read while drawing are the new ones.
  const pickTheme = (next: Theme) => {
    root.dataset.theme = next;
    setTheme(next);
  };
  const pickAccent = (next: string) => {
    if (next === DEFAULT_ACCENT) delete root.dataset.accent;
    else root.dataset.accent = next;
    setAccent(next);
  };

  return (
    <div className="design-page">
      <header className="design-bar">
        <h1>KastenFlow design system</h1>
        <a href="?design=animations">Animations</a>
        <label>
          Theme
          <select className="ui-field" style={{ width: "auto" }} value={theme} onChange={(e) => pickTheme(e.target.value as Theme)}>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label>
          Accent
          <select className="ui-field" style={{ width: "auto" }} value={accent} onChange={(e) => pickAccent(e.target.value)}>
            {accents.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {/* Density has no setting yet; its place is kept. */}
        <span data-slot="density" />
      </header>
      <main className="design-main">
        <TokensSection names={names} css={css} />
        <ListSection />
        <BarsSection />
        <KitSection />
        <SideSection />
        <MenusSection />
        <IconsSection />
        <FieldsSection />
        <Suspense fallback={null}>
          <WidgetsSection />
        </Suspense>
      </main>
      <Tooltips />
    </div>
  );
}
