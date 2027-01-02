// Agent settings at the side of a view: how much agents may do, for all of
// them, for one, and for a project. What Settings has for it in the long form
// is here beside the work it is about, so it can be changed where an agent
// asks. It stays until its button or Escape closes it.

import "../../../shell/peek/peek.css";
import "./agent-panel.css";

import { useEffect, useLayoutEffect, useRef } from "react";

import { usePresence } from "../../../lib/presence";
import { useSideRoom } from "../../../shell/peek/side-room";
import { Button, IconButton } from "../../../ui/Button";
import { focusMovedOn, placeOf, returnTo } from "../../../ui/place";
import { Segmented } from "../../../ui/Segmented";
import { SideEdge } from "../../../ui/SideEdge";
import { PanelGroup, PanelRow } from "../../../ui/SidePanel";
import { Icon } from "../../../ui/Icon";
import { boxOf } from "../../browser/bounds";
import { useOccludes } from "../../browser/occlusion";
import { usePeek } from "../../peek/store";
import { HeldAgents } from "../../workspace/views/settings/HeldAgents";
import { openSettingsAt } from "../../workspace/views/settings/jump";
import { ModeCards } from "../choice/ModeCards";
import { ProjectModes, useModeProjects } from "../choice/ProjectModes";
import { boxOf as timeBoxOf, TIME_BOXES, untilWords } from "../policy";
import { showAgent } from "../show";
import { useAgentMode } from "../store";
import { useAgentPanel } from "./state";
import { YourAgents } from "./YourAgents";

/** How long it slides out (the slow step, as in peek.css). */
const LEAVE_MS = 200;
const WIDTH = { min: 300, max: 640 } as const;
/** What the view beside keeps; with less, the panel lies over it. */
const VIEW_MIN = 340;

export default function AgentPanel() {
  const open = useAgentPanel((s) => s.open);
  const { present } = usePresence(open, LEAVE_MS);
  return present ? <Panel closing={!open} /> : null;
}

function Panel({ closing }: { closing: boolean }) {
  const el = useRef<HTMLElement>(null);
  const client = useAgentPanel((s) => s.client);
  const room = useSideRoom(el);
  const over = room > 0 && room < WIDTH.min + VIEW_MIN;
  const close = () => useAgentPanel.getState().close();
  // A web page's native window would sit over it.
  useOccludes(!closing, () => (el.current ? boxOf(el.current.getBoundingClientRect()) : null));

  useEffect(() => {
    void useAgentMode.getState().load();
  }, []);

  // The focus moves in as it opens, and back to where it was as it closes.
  useLayoutEffect(() => {
    if (closing) return;
    const root = el.current;
    const back = placeOf(document.activeElement);
    root?.focus({ preventScroll: true });
    return () => {
      if (!focusMovedOn(root)) returnTo(back);
    };
  }, [closing]);

  useEffect(() => {
    // On the window: a menu, a dialog or the chat's box has Escape first.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector('[aria-modal="true"]')) useAgentPanel.getState().close();
    };
    // A page opened at the side takes its place.
    const stop = usePeek.subscribe((now) => now.peek?.mode === "side" && useAgentPanel.getState().close());
    window.addEventListener("keydown", onKey);
    return () => {
      stop();
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <aside ref={el} tabIndex={-1} className="ui-side kasten-peek-side is-beside kasten-agent-panel" aria-label="Agent settings" data-over={over || undefined} data-state={closing ? "closing" : "open"} inert={closing}>
      <SideEdge of="agent-settings" label="Resize the agent settings" edge="left" min={WIDTH.min} max={WIDTH.max} rest={over ? 0 : VIEW_MIN} />
      <div className="ui-side-top">
        <h2 className="ui-side-title">Agent settings</h2>
        <span className="ui-side-tools">
          <IconButton icon="close" size="sm" label="Close agent settings" title="Close (Esc)" onClick={close} />
        </span>
      </div>
      <div className="ui-side-body">
        <AllAgents />
        <YourAgents first={client} />
        <Projects />
        <div className="kasten-agent-panel-more">
          <PanelRow as="button" onClick={() => showAgent()}>
            <Icon name="agent" className="size-4" />
            See what agents did
          </PanelRow>
          <PanelRow as="button" onClick={() => openSettingsAt({ group: "agents", row: "agents.mode" })}>
            <Icon name="settings" className="size-4" />
            All settings for agents
          </PanelRow>
        </div>
      </div>
    </aside>
  );
}

/** The rule that holds for every agent, and for how long while it is Auto. */
function AllAgents() {
  const view = useAgentMode((s) => s.view);
  const error = useAgentMode((s) => s.error);
  const now = Date.now();
  return (
    <section className="kasten-agent-panel-all" aria-label="All agents">
      <HeldAgents waiting={view?.waiting ?? []} />
      <ModeCards />
      {error && (
        <p role="alert" className="kasten-agent-panel-note">
          Could not read how much agents may do: {error}{" "}
          <Button size="sm" onClick={() => void useAgentMode.getState().load()}>
            Try again
          </Button>
        </p>
      )}
      {view?.mode === "autonomous" && (
        <>
          <Segmented radio label="For" value={timeBoxOf(view.until, now)} choices={TIME_BOXES.map(({ id, label }) => ({ value: id, label }))} onChange={(box) => void useAgentMode.getState().setMode("autonomous", box)} />
          <p className="kasten-agent-panel-note">{view.active === "autonomous" ? `On ${untilWords(view.until, now)}. The icon in the top bar turns it off.` : "The time you picked is over, so agents are on Balanced again. Pick a time to start another."}</p>
        </>
      )}
    </section>
  );
}

function Projects() {
  const projects = useModeProjects();
  const own = useAgentMode((s) => Object.keys(s.view?.projects ?? {}).length);
  if (projects.length === 0) return null;
  return (
    <PanelGroup name="agent-projects" title="Projects" startFolded summary={own > 0 ? `${own} with a rule of ${own === 1 ? "its" : "their"} own` : undefined}>
      <ProjectModes projects={projects} />
    </PanelGroup>
  );
}
