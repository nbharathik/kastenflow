// The sections of Home, by id. A section with nothing to show renders nothing
// and its cell folds away (home.css). Each loads when Home asks for it: those
// of the usual Home at once and together, the others as they are turned on.

import { lazyNow } from "../../lib/lazy-now";
import { CardBoundary } from "./CardBoundary";
import { CardPlace } from "./CardPlace";
import { HOME_SECTIONS, type HomeSection } from "./sections";

/** On the usual Home: asked for at once, so that they come with it. */
const GoOn = lazyNow(() => import("./go-on/GoOn").then((m) => m.GoOn));
const Needs = lazyNow(() => import("./needs/Needs").then((m) => m.Needs));
const ProjectRows = lazyNow(() => import("./ProjectRows").then((m) => m.ProjectRows));
const PinnedPart = lazyNow(() => import("./PinnedPart").then((m) => m.PinnedPart));
const Favourites = lazyNow(() => import("./Favourites").then((m) => m.Favourites));
const RecentList = lazyNow(() => import("./RecentList").then((m) => m.RecentList));
const Todos = lazyNow(() => import("./SideCards").then((m) => m.Todos));
const Inbox = lazyNow(() => import("./SideCards").then((m) => m.Inbox));
const PageDirectory = lazyNow(() => import("./PageDirectory").then((m) => m.PageDirectory));
const Schedule = lazyNow(() => import("./Schedule").then((m) => m.Schedule));
const ExtraCard = lazyNow(() => import("./ExtraCards").then((m) => m.ExtraCard));
const Week = lazyNow(() => import("./Week").then((m) => m.Week));
/** What is ahead: the line of figures and the next dates, which read the same things. */
const Figures = lazyNow(() => import("./Ahead").then((m) => m.Figures));
const Dates = lazyNow(() => import("./Ahead").then((m) => m.Dates));
const AgentsToday = lazyNow(() => import("./AgentsToday").then((m) => m.AgentsToday));
const FromEarlier = lazyNow(() => import("./FromEarlier").then((m) => m.FromEarlier));
/** Apart from the others: their pictures bring the Slides package with them. */
const ThumbCard = lazyNow(() => import("./ThumbCards").then((m) => m.ThumbCard));

/** The parts of the usual Home are fetched together as Home is drawn, not one after the other. */
export const loadUsual = (): void => {
  // Only fetched early: a part whose fetch failed loads again as it is drawn, and its card says so then.
  for (const part of [GoOn, Schedule, Needs, ProjectRows]) part.load().catch(() => {});
};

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
      return (
        <CardBoundary name="Pinned">
          <PinnedPart />
        </CardBoundary>
      );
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
      return (
        <CardBoundary name="Favourites">
          <Favourites />
        </CardBoundary>
      );
    case "projects":
      return (
        <CardBoundary name="Projects">
          <ProjectRows />
        </CardBoundary>
      );
    case "recent":
      return (
        <CardBoundary name="Recent">
          <RecentList />
        </CardBoundary>
      );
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
      return (
        <CardBoundary name="To-dos">
          <Todos withToday={withToday} withDates={withDates} />
        </CardBoundary>
      );
    case "inbox":
      return (
        <CardBoundary name="Inbox">
          <Inbox />
        </CardBoundary>
      );
    case "week":
      return (
        <CardBoundary name="This week">
          <Week waiting={<CardPlace id="week" />} />
        </CardBoundary>
      );
    case "journal":
      return (
        <CardBoundary name={HOME_SECTIONS.find((d) => d.id === id)!.label}>
          <ExtraCard waiting={<CardPlace id={id} />} />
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
