// The sections of Home, by id. A section with nothing to show renders nothing
// and its cell folds away (home.css). The ones that are heavy, or turned on by
// few, load when Home asks for them: Today (the calendar's code), Pages and the
// whiteboard, deck, week, journal and From earlier cards.

import { lazy, Suspense } from "react";

import { CardBoundary } from "./CardBoundary";
import { CardPlace } from "./CardPlace";
import { Favourites } from "./Favourites";
import { ProjectTiles } from "./ProjectTiles";
import { RecentList } from "./RecentList";
import { Inbox, Todos } from "./SideCards";
import { HOME_SECTIONS, type HomeSection } from "./sections";

const PageDirectory = lazy(() => import("./PageDirectory").then((m) => ({ default: m.PageDirectory })));
const Schedule = lazy(() => import("./Schedule").then((m) => ({ default: m.Schedule })));
const ExtraCard = lazy(() => import("./ExtraCards").then((m) => ({ default: m.ExtraCard })));
/** What is ahead: the line of figures and the next dates, which read the same things. */
const Figures = lazy(() => import("./Ahead").then((m) => ({ default: m.Figures })));
const Dates = lazy(() => import("./Ahead").then((m) => ({ default: m.Dates })));
const AgentsToday = lazy(() => import("./AgentsToday").then((m) => ({ default: m.AgentsToday })));
const FromEarlier = lazy(() => import("./FromEarlier").then((m) => ({ default: m.FromEarlier })));
/** Apart from the others: their pictures bring the Slides package with them. */
const ThumbCard = lazy(() => import("./ThumbCards").then((m) => ({ default: m.ThumbCard })));

/** `withToday`, `withDates`: Today or the next dates are on, so the to-dos leave out what those list. */
export function HomeSectionView({ id, withToday = false, withDates = false }: { id: HomeSection; withToday?: boolean; withDates?: boolean }) {
  switch (id) {
    case "figures":
      return (
        <CardBoundary name="At a glance">
          <Suspense fallback={<div className="kasten-figures" />}>
            <Figures />
          </Suspense>
        </CardBoundary>
      );
    case "dates":
      return (
        <CardBoundary name="Next dates">
          <Suspense fallback={<CardPlace id="dates" />}>
            <Dates />
          </Suspense>
        </CardBoundary>
      );
    case "favourites":
      return <Favourites />;
    case "projects":
      return <ProjectTiles />;
    case "recent":
      return <RecentList />;
    case "pages":
      return (
        <CardBoundary name="Pages">
          <Suspense fallback={<CardPlace id="pages" />}>
            <PageDirectory />
          </Suspense>
        </CardBoundary>
      );
    case "schedule":
      return (
        <CardBoundary name="Today">
          <Suspense fallback={<CardPlace id="schedule" />}>
            <Schedule />
          </Suspense>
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
          <Suspense fallback={<CardPlace id={id} />}>
            <ExtraCard id={id} />
          </Suspense>
        </CardBoundary>
      );
    case "agents":
      return (
        <CardBoundary name="Agents today">
          <Suspense fallback={<CardPlace id="agents" />}>
            <AgentsToday />
          </Suspense>
        </CardBoundary>
      );
    case "earlier":
      // No place is held: most of the wait is short, and there may be nothing to show.
      return (
        <CardBoundary name="From earlier">
          <Suspense fallback={null}>
            <FromEarlier />
          </Suspense>
        </CardBoundary>
      );
    case "boards":
    case "decks":
      return (
        <CardBoundary name={HOME_SECTIONS.find((d) => d.id === id)!.label}>
          <Suspense fallback={<CardPlace id={id} />}>
            <ThumbCard id={id} />
          </Suspense>
        </CardBoundary>
      );
  }
}
