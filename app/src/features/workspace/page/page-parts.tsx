// The parts beside a page that most openings do not show. Their code loads
// when they are first shown, or ahead of that while the window rests, once
// the page can be read. Until it is here their room is kept, so the page does
// not move.

import { useRef, type ComponentProps, type ReactNode } from "react";

import { whenIdle } from "../../../lib/idle";
import { fetchPutOff, laterPart } from "../../../lib/later";
import { lazyNow } from "../../../lib/lazy-now";
import { usePresence } from "../../../lib/presence";
import { ROOM_MS, useSidePanel, useTakesOver } from "../../../lib/room-glide";
import { useSideWidth } from "../../../ui/SideEdge";
import { editorReady } from "../../pages/editor/pool";
import { PANEL_SHARE, usePanelWidth } from "../../panel/panel-store";
import { usePaneId } from "../pane-context";
import { usePrefs } from "../prefs";

const Panel = lazyNow(() => import("../../panel/RightPanel").then((m) => m.RightPanel));
const Comments = laterPart(() => import("../../pages/comments/CommentsColumn").then((m) => m.CommentsColumn));
const Belongs = laterPart(() => import("../../come-back/BelongsHere").then((m) => m.BelongsHere));
const Source = laterPart(() => import("./SourcePanel").then((m) => m.SourcePanel));

/** The right panel's room, as wide as the panel was left. */
function PanelPlace() {
  const width = usePanelWidth(usePaneId());
  return <div className="kasten-panel-place" style={{ width, maxWidth: `${PANEL_SHARE * 100}%` }} aria-hidden="true" />;
}

/** The right panel, beside the page while `open`. It slides in and out, and the page beside it glides in step; a page that opens with its panel simply has it. */
export function PanelRoom({ open, children }: { open: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const { present, state } = usePresence(open, ROOM_MS);
  useSidePanel(
    () => box.current?.closest<HTMLElement>(".kasten-page") ?? null,
    () => (box.current?.firstElementChild as HTMLElement | null) ?? null,
    open,
  );
  useTakesOver(box);
  return (
    <div ref={box} className="kasten-panel-room" data-state={state} inert={state === "closing"}>
      {present && children}
    </div>
  );
}

export function RightPanel(props: ComponentProps<typeof Panel>) {
  return (
    <Panel waiting={<PanelPlace />} {...props} />
  );
}

/** The comments' room, as wide as they were left. */
function CommentsPlace() {
  return <div className="kasten-comments-place" style={{ width: useSideWidth("comments") }} aria-hidden="true" />;
}

export function CommentsColumn(props: ComponentProps<typeof Comments>) {
  return <Comments {...props} waiting={<CommentsPlace />} />;
}

/** The Markdown file's room, as wide as it was left. */
function SourcePlace() {
  return <div className="kasten-page-source" style={{ width: useSideWidth("markdown") }} aria-hidden="true" />;
}

export function SourcePanel(props: ComponentProps<typeof Source>) {
  return <Source {...props} waiting={<SourcePlace />} />;
}

/** The pages that may belong here, under the text; its code loads with the first page shown, and not when it is turned off. */
export function BelongsHere(props: ComponentProps<typeof Belongs>) {
  return usePrefs((s) => s.comeBack) ? <Belongs {...props} /> : null;
}

/** The code of all of them, with everything else that was put off (and for tests that look at once). */
export const pageParts = (): Promise<unknown> => Promise.all([Panel.load(), fetchPutOff()]);

/** Fetches it when the first page can be read. A development build compiles each file when it is asked for, so there it waits for the first use. */
export function fetchPageParts(): void {
  if (import.meta.env.MODE === "test" || import.meta.env.DEV) return;
  const rest = editorReady().then(() => new Promise<void>((resolve) => void whenIdle(resolve, 4000)));
  // Ahead of need: each part is fetched again, and says what is wrong, when it is shown.
  void rest.then(pageParts).catch(() => {});
}
