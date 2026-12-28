import { type JSX, useMemo, useRef } from "react";

import { keysOf, runCommand } from "../commands/index.ts";
import { useUiValue } from "../chrome/useUiValue.ts";
import { ExportStatus } from "../exporting/ExportStatus.tsx";
import { useKeptLibrary } from "../layouts/library-cache.ts";
import { CollapsedMenu } from "../menus/CollapsedMenu.tsx";
import { MenuBar } from "../menus/MenuBar.tsx";
import { MenuSearch } from "../menus/MenuSearch.tsx";
import type { EditorSession } from "../session/session.ts";
import { PageNewsLine } from "../sources/PageNewsLine.tsx";
import type { EditorUi } from "../ui-state.ts";
import { IconButton } from "../ui/Button.tsx";
import { useAiStatus } from "../panels/ai/useAiStatus.ts";
import { useEditorValue } from "../useEditor.ts";
import { useElementSize } from "../useElementSize.ts";
import { DeckTitle } from "./DeckTitle.tsx";
import { ExportButton } from "./ExportButton.tsx";
import { FavouriteStar } from "./FavouriteStar.tsx";
import { MoreMenu } from "./MoreMenu.tsx";
import { SaveStatus } from "./SaveStatus.tsx";
import { SlideshowButton } from "./SlideshowButton.tsx";
import "./titlebar.css";

/** What the Assistant button says besides its name when the assistant is not at rest. */
const AI_WORDS = { working: "working", paused: "paused", failed: "last request failed" } as const;

/** Below this width the menus fold into one button: the name and the buttons at the right would otherwise squeeze them. */
const FOLD_MENUS_BELOW = 900;

/** Below this width the assistant, the exports and the search fold into one More menu: the name, the Menu button and Present need the room. */
const MORE_BELOW = 560;

/**
 * The slim bar at the top, one row: a way back when the host gives one, the deck's name (click to rename) with its star and a mark for
 * where saving stands, the menus File to Help (one Menu button in a narrow window) and the search over them, and at the right the file
 * that is being made (while there is one), the assistant, the exports and Present, each an icon whose name is in its tooltip. While
 * saving is paused the banner that says so takes a row of its own under these.
 */
export function TitleBar({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element {
  const status = useEditorValue(session, (state) => state.saving.status);
  const conflict = status === "conflict";
  // A message that needs reading (saving paused, or failed) is too long to share the row with the menus.
  const stacked = conflict || status === "error";
  // One part at a time, so that a zoom or an opened panel does not draw the bar again.
  const dock = useUiValue(ui, (state) => state.dock);
  const fullScreen = useUiValue(ui, (state) => state.fullScreen);
  // What the assistant is doing for this deck shows on its button, so it is seen with the panel closed.
  const aiStatus = useAiStatus(session.host);
  const ctx = useMemo(() => ({ session, ui }), [session, ui]);
  // My layouts are read for as long as the editor is open, so the Layout menu can list them the moment it opens.
  useKeptLibrary(session);

  // The host gives its actions to the editor after the first draw: setting them bumps this, so the bar is drawn again with them.
  useUiValue(ui, (state) => state.actionsRevision);
  const bar = useRef<HTMLDivElement>(null);
  const { w } = useElementSize(bar);
  const folded = w > 0 && w < FOLD_MENUS_BELOW;
  const tight = w > 0 && w < MORE_BELOW;

  const { close, home } = ui.actions;
  // Back is the place the person came from. A host that has only its list of decks gives the arrow that.
  const back = close ?? home;
  /** Full screen is left first, so the window is given back before the deck is closed. */
  const goBack = (): void => {
    ui.setFullScreen(false);
    back?.();
  };
  return (
    <div ref={bar} className={`ks-titlebar${conflict ? " is-conflict" : ""}${stacked ? " is-stacked" : ""}`}>
      {back ? <IconButton icon="arrow-left" label={close ? "Back" : "Slides home"} onClick={goBack} /> : null}
      <div className="ks-title-block">
        <DeckTitle session={session} ui={ui} />
        <FavouriteStar session={session} />
        {ui.actions.titleMark}
        <SaveStatus session={session} />
      </div>
      {folded ? <CollapsedMenu session={session} ui={ui} /> : <MenuBar session={session} ui={ui} />}
      {tight ? null : <MenuSearch session={session} ui={ui} />}
      {/* The bar's spare room, with the file that is being made at its end. */}
      <ExportStatus ui={ui} />
      <PageNewsLine session={session} ui={ui} />
      {/* On, it says in words how to get out; it is turned on in the View menu, or with its keys. */}
      {fullScreen ? <IconButton icon="minimize" label="Exit full screen" keys={keysOf("view.full-screen")} on text="Exit full screen" className="ks-title-exit" onClick={() => void runCommand("view.full-screen", ctx)} /> : null}
      {tight ? (
        // Too narrow for the buttons: they move into one More menu rather than being clipped.
        <MoreMenu session={session} ui={ui} {...(aiStatus === "idle" ? {} : { dot: aiStatus })} />
      ) : (
        <>
          <IconButton
            icon="sparkles"
            label={aiStatus === "idle" ? "Assistant" : `Assistant, ${AI_WORDS[aiStatus]}`}
            on={dock === "ai"}
            className="ks-title-ai"
            {...(aiStatus === "idle" ? {} : { dot: aiStatus })}
            onClick={() => void runCommand("view.ai-panel", ctx)}
          />
          <ExportButton session={session} ui={ui} />
        </>
      )}
      <SlideshowButton session={session} ui={ui} />
    </div>
  );
}
