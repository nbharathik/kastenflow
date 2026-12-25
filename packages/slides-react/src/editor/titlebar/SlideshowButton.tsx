import { type JSX, useEffect, useMemo, useState } from "react";

import { MATTES, readMatte, writeMatte } from "../../present/matte.ts";
import { readControls, readKeepInk, readPictureZoom, readToolbar, writeControls, writeKeepInk, writePictureZoom, writeToolbar } from "../../present/options.ts";
import { aboutHowLong } from "../../present/talk-pace.ts";
import { useLastRun } from "../../present/useLastRun.ts";
import type { ScreenInfo } from "../host.ts";
import { keysOf, runCommand } from "../commands/index.ts";
import { type Row, SEPARATOR, commandItem, groups, plainItem, submenu } from "../menus/build.ts";
import type { MenuItem } from "../ui/Menu.tsx";
import { INTERVALS, intervalName, intervalOf, isLooping, setAutoAdvance, setLoop, showsOf } from "./present-settings.ts";
import { DropMenu } from "../menus/DropMenu.tsx";
import { useDropdown } from "../menus/useDropdown.ts";
import type { EditorSession } from "../session/session.ts";
import { rehearsalsOf } from "../rehearsal-host.ts";
import { useEditorValue } from "../useEditor.ts";
import type { EditorUi } from "../ui-state.ts";
import { Icon } from "../ui/Icon.tsx";
import { loadScreens, presentOnRows } from "./present-on.ts";

/**
 * Present: the button that presents from the slide shown, and a caret beside it with the other ways to start; everything that is set
 * once and left alone is under Options. It is the one filled button of the bar.
 */
export function SlideshowButton({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element {
  const dd = useDropdown();
  const ctx = useMemo(() => ({ session, ui }), [session, ui]);
  const can = ui.actions.present !== undefined;
  // The displays attached are asked for when the options open: one may have been plugged in since.
  const screens = session.host.screens;
  const [displays, setDisplays] = useState<string[]>([]);
  const [info, setInfo] = useState<ScreenInfo[]>([]);
  const opened = dd.anchor !== null;
  useEffect(() => {
    if (!screens || !opened) return;
    let current = true;
    void loadScreens(screens).then((found) => {
      if (!current) return;
      setDisplays(found.names);
      setInfo(found.info);
    });
    return () => {
      current = false;
    };
  }, [screens, opened]);
  // Only the open menu says anything about the deck: closed, a key typed on a slide does not draw the button again.
  const deck = useEditorValue(session, (state) => (opened ? state.deck : null)) ?? session.deck;
  const lastRun = useLastRun(deck, rehearsalsOf(session.host), opened);
  return (
    <div className="ks-present">
      <button
        type="button"
        className="ks-btn ks-text-btn is-primary ks-present-main"
        aria-label="Present"
        disabled={!can}
        data-tip={can ? `Present from this slide (${keysOf("view.present") ?? "Ctrl+Enter"})` : "Presenting is not available here"}
        onClick={() => void runCommand("view.present", ctx)}
      >
        <Icon name="presentation" size={15} />
        <span className="ks-present-label">Present</span>
      </button>
      <button type="button" className="ks-btn ks-text-btn is-primary ks-present-caret" aria-label="Ways to present" data-tip="Ways to present" disabled={!can} {...dd.trigger}>
        <Icon name="chevron-down" size={14} />
      </button>
      <DropMenu
        dd={dd}
        ui={ui}
        label="Ways to present"
        items={() => {
          const matte = readMatte();
          const controls = readControls();
          const toolbar = readToolbar();
          const on = presentOnRows(screens, displays, info);
          const about = aboutHowLong(deck, lastRun);
          const shows = showsOf(deck);
          const looping = isLooping(deck);
          const interval = intervalOf(deck);
          const ink = readKeepInk();
          const zoom = readPictureZoom();
          return groups(
            // The ways to start.
            [
              commandItem("view.present", ctx, { label: "From this slide" }),
              commandItem("view.present-start", ctx, { label: "From the beginning" }),
              commandItem("view.presenter", ctx, { label: "With presenter view" }),
              commandItem("view.rehearse", ctx, about ? { trailing: <span className="ks-kbd">{`About ${about.minutes} min`}</span> } : {}),
              commandItem("view.present-window", ctx),
            ],
            // Where, with two or more displays, and which slides, where the deck has shows of its own.
            [
              on.length > 0 && submenu("present-on", "Present on", on, "monitor-play"),
              submenu("custom-show", "Custom show", [
                ...shows.map((show) => plainItem(`show-${show.id}`, show.name, () => ui.actions.present?.("start", { show: show.id }))),
                shows.length > 0 && SEPARATOR,
                plainItem("shows-edit", shows.length > 0 ? "Edit custom shows…" : "New custom show…", () => ui.openDialog("custom-shows")),
              ].filter((item): item is MenuItem => item !== false)),
              submenu("show-options", "Options", [
                plainItem("loop", "Loop until Esc", () => setLoop(session, !looping), { checked: looping }),
                submenu(
                  "auto-advance",
                  "Move on by itself",
                  INTERVALS.map((seconds) => plainItem(`auto-${seconds}`, intervalName(seconds), () => setAutoAdvance(session, seconds), { checked: seconds === interval })),
                ) as MenuItem,
                plainItem("keep-ink", "Keep pen ink on its slide", () => writeKeepInk(!ink), { checked: ink }),
                plainItem("picture-zoom", "Click a picture to zoom in", () => writePictureZoom(!zoom), { checked: zoom }),
                SEPARATOR,
                // A slide is shown whole and centred, never cropped; the matte is what shows round it on a screen of another shape.
                submenu(
                  "matte",
                  "Colour round the slide",
                  MATTES.map((choice) => plainItem(`matte-${choice.value}`, choice.label, () => writeMatte(choice.value), { checked: choice.value === matte })),
                  "palette",
                ) as MenuItem,
                plainItem("controls", "Arrows and progress bar", () => writeControls(!controls), { checked: controls }),
                plainItem("toolbar", "Show the toolbar while presenting", () => writeToolbar(!toolbar), { checked: toolbar }),
                SEPARATOR,
                commandItem("view.present-scroll", ctx) as MenuItem,
                commandItem("view.rehearsals", ctx) as MenuItem,
                ...(session.host.voice ? [commandItem("view.voice", ctx) as MenuItem] : []),
                commandItem("view.presenting-help", ctx) as MenuItem,
              ], "settings"),
            ].filter((item): item is Row => item !== false),
          );
        }}
      />
    </div>
  );
}
