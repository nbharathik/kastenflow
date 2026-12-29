// The starters and the person's own templates as the pickers show them: the
// "/smart" menu in a page and the gallery. The app has the list; the browser
// preview has no app behind it and shows the names it knows.

import { inTauri } from "../../../lib/api";
import { ICONS, type IconName } from "../../../ui/icons";
import { type AuthorBackend, type StarterInfo, tauriAuthorBackend } from "../author/backend";
import { STARTERS } from "../author/starter-list";
import { YOURS } from "./arrange";

export interface StarterChoice {
  id: string;
  name: string;
  summary: string;
  icon: IconName;
  group: string;
  words: string;
  mine: boolean;
  /** Best as a block inside a page. */
  block: boolean;
}

/** For a starter whose list says no more than its name. */
const FACES: Record<string, { icon: IconName; group: string }> = {
  dashboard: { icon: "dashboard", group: "Show" },
  tracker: { icon: "todo", group: "Track" },
  gallery: { icon: "gallery", group: "Show" },
  map: { icon: "map", group: "Show" },
  timeline: { icon: "timeline", group: "Plan" },
};

const known: Record<string, string> = Object.fromEntries(STARTERS.map((s) => [s.id, s.words]));

function choiceOf(starter: StarterInfo): StarterChoice {
  const { id, name, summary, mine } = starter;
  const face = FACES[id];
  // An icon the app does not have is not drawn at all, so a name it does not know falls back.
  const icon = starter.icon && starter.icon in ICONS ? (starter.icon as IconName) : (face?.icon ?? (mine ? "template" : "code"));
  return { id, name, summary, icon, group: mine ? YOURS : starter.group || face?.group || "Show", words: known[id] ?? "", mine, block: starter.kind === "block" };
}

/** The starters, then the person's own templates. */
export async function loadStarters(backend?: AuthorBackend): Promise<StarterChoice[]> {
  if (!backend && !inTauri()) return STARTERS.map((s) => choiceOf({ id: s.id, name: s.name, summary: "", mine: false }));
  return (await (backend ?? tauriAuthorBackend).starters()).map(choiceOf);
}
