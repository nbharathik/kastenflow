// What Home adds to its pane's row: the date, Customize and "+ New".

import { dateOf } from "../../lib/dates";
import { useToday } from "../../lib/use-today";
import { Icon } from "../../ui/Icon";
import { Customize } from "../dashboard/Customize";
import { usePrefs } from "../workspace/prefs";
import { NewMenu } from "./NewMenu";
import { designHome, editHome } from "./own-home-menu";
import { HOME_DEFAULT, HOME_SECTIONS, homeSections, homeZones, savedHome, type HomeSection } from "./sections";

const dateLine = (day: string) => dateOf(day).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

export function HomeAside() {
  const saved = usePrefs((s) => s.homeSections);
  const sections = homeSections(saved);
  const zones = homeZones(saved);
  // Rolls on at midnight.
  const today = useToday();
  const save = (next: string[] | null) => usePrefs.getState().set({ homeSections: next });
  return (
    <>
      <p className="kasten-home-date">{dateLine(today)}</p>
      <Customize
        label="Home"
        defs={HOME_SECTIONS}
        sections={sections}
        defaults={HOME_DEFAULT}
        resetLabel="Reset to the usual layout"
        columns={{
          of: (id: HomeSection) => zones.get(id) ?? "main",
          put: (id, column) => save(savedHome(sections, new Map(zones).set(id, column))),
          moved: saved?.some((word) => /^(main|side):/.test(word)) ?? false,
          reset: () => save(null),
        }}
        onChange={(next) => save(savedHome(next, zones))}
        // More than to show and arrange: the parts as blocks of a page, with all that a page can hold beside them.
        lead={
          <div className="kasten-home-own">
            <button type="button" onClick={editHome}>
              <Icon name="compose" className="size-[15px]" />
              Edit Home as a page
            </button>
            <button type="button" onClick={designHome}>
              <Icon name="sparkle" className="size-[15px]" />
              Ask AI to design Home
            </button>
          </div>
        }
      />
      <NewMenu />
    </>
  );
}
