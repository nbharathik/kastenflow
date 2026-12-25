// The sections of Home, by id. A section with nothing to show renders nothing
// and its cell folds away (home.css). The ones that are heavy, or turned on by
// few, load when Home asks for them: Today (the calendar's code), Pages and the
// whiteboard, deck, week, journal and From earlier cards.

import { lazyNow } from "../../lib/lazy-now";
import { PinnedSlot } from "../collections/PinnedSlot";
import { CardBoundary } from "./CardBoundary";
import { CardPlace } from "./CardPlace";
import { Favourites } from "./Favourites";
import { GoOn } from "./go-on/GoOn";
import { RecentList } from "./RecentList";
import { Inbox, Todos } from "./SideCards";
import { HOME_SECTIONS, type HomeSection } from "./sections";

const Needs = lazyNow(() => import("./needs/Needs").then((m) => m.Needs));
const ProjectRows = lazyNow(() => import("./ProjectRows").then((m) => m.ProjectRows));
const PageDirectory = lazyNow(() => import("./PageDirectory").then((m) => m.PageDirectory));
const Schedule = lazyNow(() => import("./Schedule").then((m) => m.Schedule));
const ExtraCard = lazyNow(() => import("./ExtraCards").then((m) => m.ExtraCard));
/** What is ahead: the line of figures and the next dates, which read the same things. */
const Figures = lazyNow(() => import("./Ahead").then((m) => m.Figures));
const Dates = lazyNow(() => import("./Ahead").then((m) => m.Dates));
const AgentsToday = lazyNow(() => import("./AgentsToday").then((m) => m.AgentsToday));
const FromEarlier = lazyNow(() => import("./FromEarlier").then((m) => m.FromEarlier));
/** Apart from the others: their pictures bring the Slides package with them. */
const ThumbCard = lazyNow(() => import("./ThumbCards").then((m) => m.ThumbCard));

/** `withToday`, `withDates`: Today or the next dates are on, so the to-dos leave out what those list. */
export function HomeSectionView({ id, withToday = false, withDates = false }: { id: HomeSection; withToday?: boolean; withDates?: boolean }) {
  switch (id) {
    case "goon":
      return (
        <CardBoundary name="Go on with">
          <GoOn />
        </CardBoundary>
      );
    case "needs":
      return (
        <CardBoundary name="Needs you">
          <Needs />
        </CardBoundary>
      );
    case "pinned":
      return <PinnedSlot scope={{ kind: "home" }} />;
    case "figures":
      return (
        <CardBoundary name="At a glance">
          <Figures waiting={<div className="kasten-figures" />} />
        </CardBoundary>
      );
    case "dates":
      return (
        <CardBoundary name="Next dates">
          <Dates waiting={<CardPlace id="dates" />} />
        </CardBoundary>
      );
    case "favourites":
      return <Favourites />;
    case "projects":
      return (
        <CardBoundary name="Projects">
          <ProjectRows />
        </CardBoundary>
      );
    case "recent":
      return <RecentList />;
    case "pages":
      return (
        <CardBoundary name="Pages">
          <PageDirectory waiting={<CardPlace id="pages" />} />
        </CardBoundary>
      );
    case "schedule":
      return (
        <CardBoundary name="Today">
          <Schedule waiting={<CardPlace id="schedule" />} />
        </CardBoundary>
      );
    case "todo":
      return <Todos withToday={withToday} withDates={withDates} />;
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
