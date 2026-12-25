// Settings → Sidebar and Home: which sections the Home page shows. The same choice as
// Customize on Home; the order is arranged there.

import { sameList, toggled } from "../../../dashboard/sections";
import { HOME_DEFAULT, HOME_SECTIONS, homeSections, homeZones, savedHome, type HomeSection } from "../../../home/sections";
import { usePrefs } from "../../prefs";
import { Group, Switch } from "./parts";
import { useReset } from "./reset";

const choose = (next: HomeSection[]) => usePrefs.getState().set({ homeSections: savedHome(next, homeZones(usePrefs.getState().homeSections)) });

export function HomeSettings() {
  const shown = homeSections(usePrefs((s) => s.homeSections));
  // The order is arranged on Home itself, and goes back with the group.
  const moved = !sameList(shown.filter((id) => HOME_DEFAULT.includes(id)), HOME_DEFAULT.filter((id) => shown.includes(id)));
  useReset("home.order", "The order of Home’s sections", moved, () => usePrefs.getState().set({ homeSections: null }));
  return (
    <Group title="Home">
      {HOME_SECTIONS.map((section) => (
        <Switch
          key={section.id}
          id={`home.${section.id}`}
          icon={section.icon}
          usual={HOME_DEFAULT.includes(section.id)}
          checked={shown.includes(section.id)}
          onChange={(on) => on !== shown.includes(section.id) && choose(toggled(shown, section.id, HOME_SECTIONS))}
        />
      ))}
    </Group>
  );
}
