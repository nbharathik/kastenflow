// Home: the start page. One line at the top to write something down; under it
// what you were on, today, what needs you and your projects, and a page from
// earlier. It fills the window: one column, two, or three where there is room
// for them, in the person's own order. Everything else is in Customize, off
// until asked for. A blank vault offers a first page and the tour.

import "../dashboard/dashboard.css";
import "./home.css";
import "./cards.css";

import { lazy, Suspense, useMemo, useRef } from "react";

import { laterPart } from "../../lib/later";
import { useNarrow } from "../../lib/use-narrow";
import { Button } from "../../ui/Button";
import { ViewFrame } from "../../ui/ViewFrame";
import { BackupCard } from "../backup/told-up-front";
import { useBoards } from "../boards/store";
import { pinnedIn, usePins } from "../collections/pins";
import { useDiagrams } from "../diagrams/store";
import { useDecks } from "../slides/store";
import { ReviewBanner } from "../review-screens/ReviewBanner";
import { usePrefs } from "../workspace/prefs";
import { StartHere } from "../start-here/StartHere";
import { useStarting } from "../start-here/model";
import { useWorkspace } from "../workspace/store";
import { CaptureBar } from "./CaptureBar";
import { HomeAside } from "./HomeAside";
import { useHomeKeys } from "./home-keys";
import { useHomePins } from "./home-pins";
import { HomeSectionView, loadUsual } from "./HomeSections";
import { useKeptRoom } from "./kept-room";
import { homeSections, homeZones, inColumns, inZone, type HomeSection } from "./sections";

const ContinueReading = lazy(() => import("../sources/ContinueReading").then((m) => ({ default: m.ContinueReading })));
// It waits for what the vault answers in any case, and stands last.
const AgentStrip = laterPart(() => import("./AgentStrip").then((m) => m.AgentStrip));

loadUsual();

const HERE = { kind: "home" } as const;

/** From these widths on there are two columns, and three. */
const WIDE = 880;
const WIDEST = 1440;

export function Home() {
  const saved = usePrefs((s) => s.homeSections);
  const sections = homeSections(saved);
  const zones = homeZones(saved);
  const ready = useWorkspace((s) => s.ready);
  // A new vault has only its templates: offer a first page, or the tour.
  const blank = useWorkspace((s) => s.notes.every((n) => n.kind === "template"));
  const others = useBoards((s) => s.list.length) + useDecks((s) => s.list.length) + useDiagrams((s) => s.list.length);
  const welcome = ready && blank && others === 0;
  const starting = useStarting();
  const withToday = sections.includes("schedule");
  const withDates = sections.includes("dates");
  const page = useRef<HTMLDivElement>(null);
  // Known before the first paint, so that what is read first also comes first for the keys and a screen reader.
  const narrow = useNarrow(page, WIDE);
  const widest = !useNarrow(page, WIDEST);
  const { room } = useKeptRoom(page);
  const ownPins = useHomePins((s) => s.paths.length > 0);
  const pins = usePins((s) => pinnedIn(s.pins, HERE).length > 0) || ownPins;
  useHomeKeys(page);
  const aside = useMemo(() => <HomeAside />, []);
  const cell = (id: HomeSection) => (
    <div key={id} className="kasten-home-cell" data-section={id} data-held={room[id] ? "" : undefined} style={room[id] ? { minHeight: room[id] } : undefined}>
      <HomeSectionView id={id} withToday={withToday} withDates={withDates} />
    </div>
  );
  const greeting = welcome && !starting;
  const side = narrow || greeting ? [] : inZone(sections, "side", zones, saved !== null);
  const [main, next] = inColumns(narrow ? sections : inZone(sections, "main", zones, saved !== null), !narrow && !greeting && (widest || side.length === 0));
  return (
    <ViewFrame title="Home" width="wide" aside={aside} className="kasten-home">
      <div ref={page} className="kasten-home-page">
        <div className="kasten-home-column">
          <div className="kasten-home-top">
            <CaptureBar />
            {/* Only when the weekly reminder is on and its day has come. */}
            <ReviewBanner />
            {/* A new vault's first steps, until they are closed. */}
            <StartHere />
          </div>
          {greeting ? <Welcome /> : main.map(cell)}
          {/* PDFs and kept pages being read, where "Go on with" does not have them. */}
          {!welcome && !sections.includes("goon") && (
            <div className="kasten-home-cell" data-section="reading">
              <Suspense fallback={null}>
                <ContinueReading />
              </Suspense>
            </div>
          )}
          {/* What is pinned here shows with the first pin. */}
          {!welcome && !sections.includes("pinned") && pins && cell("pinned")}
          {/* These come once they are read, so they stand last and push nothing down: one line when agents changed
              something today (the card says it in full), and, while backup is off, the way to it. */}
          {!welcome && !sections.includes("agents") && <AgentStrip />}
          <BackupCard />
        </div>
        {next.length > 0 && <div className="kasten-home-column">{next.map(cell)}</div>}
        {side.length > 0 && <aside className="kasten-home-column">{side.map(cell)}</aside>}
      </div>
    </ViewFrame>
  );
}

function Welcome() {
  const { newPage, takeTour } = useWorkspace.getState();
  return (
    <section className="kasten-home-welcome" aria-label="Getting started">
      <p className="text-16 font-semibold">Your notes folder, ready for you</p>
      <p className="mt-1.5 max-w-sm text-13 text-muted">Write a first page or catch a quick note above. The tour shows what else KastenFlow can do, in a page of its own.</p>
      <div className="mt-4 flex gap-2">
        <Button tone="primary" icon="compose" onClick={() => newPage()}>
          New page
        </Button>
        <Button icon="help" onClick={() => void takeTour()}>
          Take the tour
        </Button>
      </div>
    </section>
  );
}
