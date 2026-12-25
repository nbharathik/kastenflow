// Home: the start page, short enough to take in at a glance. One line at the
// top to write something down, then what is due in a line of figures, a list of
// what you were on with the next dates under it, and a slim column beside them
// for today, the to-dos and the journal. Everything else is in Customize, off
// until asked for. A blank vault offers a first page and the tour.

import "../dashboard/dashboard.css";
import "./home.css";
import "./cards.css";

import { lazy, Suspense, useMemo, useRef } from "react";

import { laterPart } from "../../lib/later";
import { Button } from "../../ui/Button";
import { ViewFrame } from "../../ui/ViewFrame";
import { BackupCard } from "../backup/told-up-front";
import { useBoards } from "../boards/store";
import { PinnedSlot } from "../collections/PinnedSlot";
import { useDiagrams } from "../diagrams/store";
import { useDecks } from "../slides/store";
import { ReviewBanner } from "../review-screens/ReviewBanner";
import { usePrefs } from "../workspace/prefs";
import { StartHere } from "../start-here/StartHere";
import { useStarting } from "../start-here/model";
import { useWorkspace } from "../workspace/store";
import { CaptureBar } from "./CaptureBar";
import { HomeAside } from "./HomeAside";
import { HomeSectionView } from "./HomeSections";
import { useKeptRoom } from "./kept-room";
import { homeSections, inZone, type HomeSection } from "./sections";

const ContinueReading = lazy(() => import("../sources/ContinueReading").then((m) => ({ default: m.ContinueReading })));
// It waits for what the vault answers in any case, and stands last.
const AgentStrip = laterPart(() => import("./AgentStrip").then((m) => m.AgentStrip));

export function Home() {
  const saved = usePrefs((s) => s.homeSections);
  const sections = homeSections(saved);
  const ready = useWorkspace((s) => s.ready);
  // A new vault has only its templates: offer a first page, or the tour.
  const blank = useWorkspace((s) => s.notes.every((n) => n.kind === "template"));
  const others = useBoards((s) => s.list.length) + useDecks((s) => s.list.length) + useDiagrams((s) => s.list.length);
  const welcome = ready && blank && others === 0;
  const starting = useStarting();
  const main = inZone(sections, "main");
  const side = inZone(sections, "side");
  const withToday = sections.includes("schedule");
  const withDates = sections.includes("dates");
  const body = useRef<HTMLDivElement>(null);
  const room = useKeptRoom(body);
  const aside = useMemo(() => <HomeAside />, []);
  const cell = (id: HomeSection) => (
    <div key={id} className="kasten-home-cell" data-section={id} style={room[id] ? { minHeight: room[id] } : undefined}>
      <HomeSectionView id={id} withToday={withToday} withDates={withDates} />
    </div>
  );
  return (
    <ViewFrame title="Home" aside={aside} className="kasten-home">
      <div className="kasten-home-page">
        <CaptureBar />
        {/* Only when the weekly reminder is on and its day has come. */}
        <ReviewBanner />
        {/* A new vault's first steps, until they are closed. */}
        <StartHere />
        <div ref={body} className="kasten-home-body">
          <div className="kasten-home-main">
            {welcome && !starting ? <Welcome /> : main.map(cell)}
            {/* PDFs and kept pages being read; nothing shows without one. */}
            {!welcome && (
              <div className="kasten-home-cell" data-section="reading">
                <Suspense fallback={null}>
                  <ContinueReading />
                </Suspense>
              </div>
            )}
            {/* Collections pinned here; nothing shows until one is. */}
            {!welcome && (
              <div className="kasten-home-cell" data-section="collections">
                <PinnedSlot scope={{ kind: "home" }} />
              </div>
            )}
          </div>
          {side.length > 0 && <aside className="kasten-home-side">{side.map(cell)}</aside>}
        </div>
        {/* These come once they are read, so they stand last and push nothing down: one line when agents changed
            something today (the card says it in full), and, while backup is off, the way to it. */}
        {!welcome && !sections.includes("agents") && <AgentStrip />}
        <BackupCard />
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
