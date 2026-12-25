// The sections of Home, by id. A section with nothing to show renders nothing
// and its cell folds away (home.css). The ones that are heavy, or turned on by
// few, load when Home asks for them: Today (the calendar's code) and the
// whiteboard, deck, week, journal and From earlier cards.


import { lazyNow } from "../../lib/lazy-now";
import { CardBoundary } from "./CardBoundary";
import { CardPlace } from "./CardPlace";
import { Favourites } from "./Favourites";
import { PageDirectory } from "./PageDirectory";
import { ProjectTiles } from "./ProjectTiles";
import { RecentList } from "./RecentList";
import { Inbox, Todos } from "./SideCards";
import { HOME_SECTIONS, type HomeSection } from "./sections";

const Schedule = lazyNow(() => import("./Schedule").then((m) => m.Schedule));
const ExtraCard = lazyNow(() => import("./ExtraCards").then((m) => m.ExtraCard));
const AgentsToday = lazyNow(() => import("./AgentsToday").then((m) => m.AgentsToday));
const FromEarlier = lazyNow(() => import("./FromEarlier").then((m) => m.FromEarlier));
/** Apart from the others: their pictures bring the Slides package with them. */
const ThumbCard = lazyNow(() => import("./ThumbCards").then((m) => m.ThumbCard));

/** `withToday`: Today is on, so the to-dos leave out what is due today. */
export function HomeSectionView({ id, withToday = false }: { id: HomeSection; withToday?: boolean }) {
  switch (id) {
    case "favourites":
      return <Favourites />;
    case "projects":
      return <ProjectTiles />;
    case "recent":
      return <RecentList />;
    case "pages":
      return <PageDirectory />;
    case "schedule":
      return (
        <CardBoundary name="Today">
          <Schedule waiting={<CardPlace id="schedule" />} />
        </CardBoundary>
      );
    case "todo":
      return <Todos withToday={withToday} />;
    case "inbox":
      return <Inbox />;
    case "week":
    case "journal":
      return (
        <CardBoundary name={HOME_SECTIONS.find((d) => d.id === id)!.label}>
          <ExtraCard waiting={<CardPlace id={id} />} id={id} />
        </CardBoundary>
      );
    case "agents":
      return (
        <CardBoundary name="Agents today">
          <AgentsToday waiting={<CardPlace id="agents" />} />
        </CardBoundary>
      );
    case "earlier":
      // No place is held: most of the wait is short, and there may be nothing to show.
      return (
        <CardBoundary name="From earlier">
          <FromEarlier />
        </CardBoundary>
      );
    case "boards":
    case "decks":
      return (
        <CardBoundary name={HOME_SECTIONS.find((d) => d.id === id)!.label}>
          <ThumbCard waiting={<CardPlace id={id} />} id={id} />
        </CardBoundary>
      );
  }
}
