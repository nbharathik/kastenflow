import { useMemo, useState } from "react";

import { WidgetSettings } from "../../features/widgets/settings/WidgetSettings";
import { change } from "../../features/widgets/model/change";
import type { WidgetHost } from "../../features/widgets/view/host";
import { WidgetView } from "../../features/widgets/view/WidgetView";
import { Section } from "./Section";
import { WIDGETS } from "./widget-examples";

/** One widget that keeps its changes for as long as this page is open. */
function Example({ first, wide }: { first: string; wide: boolean }) {
  const [source, setSource] = useState(first);
  const host = useMemo<WidgetHost>(() => {
    let text = first;
    const write = (next: string) => setSource((text = next));
    return { place: "page", editable: true, pagePath: null, pageBody: () => "", source: () => text, change: (path, changes) => write(change(text, path, changes)), replace: write };
  }, [first]);
  return (
    <div className="design-widget">
      <div style={{ width: wide ? 520 : 220 }}>
        <WidgetView source={source} host={host} />
      </div>
      {wide && (
        <details>
          <summary>Settings</summary>
          <div style={{ width: 296 }}>
            <WidgetSettings source={source} path={[]} host={host} />
          </div>
        </details>
      )}
    </div>
  );
}

/** Every part of a widget, as wide as in a page and in a narrow column. */
export function WidgetsSection() {
  return (
    <Section id="widgets" title="Widgets" note="Small blocks drawn from lines of text. Left as in a page, right in a column 220 px wide.">
      {WIDGETS.map((source) => (
        <div key={source} style={{ display: "flex", gap: 48, alignItems: "flex-start", marginBottom: 32 }}>
          <Example first={source} wide />
          <Example first={source} wide={false} />
        </div>
      ))}
    </Section>
  );
}
