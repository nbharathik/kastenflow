// What is new in the version that runs: its page among the releases, opened
// from the notice after an update or from About in Settings, which has a dot until then.

import { openUrl, type AppInfo } from "../../lib/api";
import { said } from "../../lib/said";
import { updatePrefs } from "./prefs";
import { useUpdates } from "./store";

/** The app was updated to `version`; undefined once its news were opened. */
export function setNews(version: string | undefined): void {
  updatePrefs({ news: version });
  useUpdates.setState({ news: version });
}

/** Opens what is new in the version that runs. */
export function openNews(info: Pick<AppInfo, "appVersion" | "releases">, open = openUrl): void {
  void open(`${info.releases}/tag/v${info.appVersion}`).then(() => setNews(undefined), said("Could not open the link"));
}
