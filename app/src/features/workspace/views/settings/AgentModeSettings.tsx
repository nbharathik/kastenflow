// Settings → AI agents → How much agents may do: three cards (Ask first,
// Balanced, Auto) with one plain sentence each, a time box for Auto, and a mode
// of its own for any project. Only a person changes it; the core keeps it in
// the vault's settings and says what holds. The panel at the side
// (agents/panel) has the same choices beside the work.

import { useEffect } from "react";

import { Button } from "../../../../ui/Button";
import { Wait } from "../../../../ui/Wait";
import { ModeCards } from "../../../agents/choice/ModeCards";
import { ProjectModes, useModeProjects } from "../../../agents/choice/ProjectModes";
import { boxOf, TIME_BOXES, untilWords } from "../../../agents/policy";
import { useAgentMode } from "../../../agents/store";
import { useWorkspace } from "../../store";
import { goFromSettings } from "./jump";
import { HeldAgents } from "./HeldAgents";
import { Block, Extra, Group, Note, Row, Segmented } from "./parts";

export function AgentModeSettings() {
  const client = useWorkspace((s) => s.client);
  const view = useAgentMode((s) => s.view);
  const error = useAgentMode((s) => s.error);
  const projects = useModeProjects();

  useEffect(() => {
    void useAgentMode.getState().load();
  }, [client]);

  const mode = view?.mode ?? "balanced";
  const own = Object.keys(view?.projects ?? {});

  return (
    <Group title="Changes agents make" sub help="Ask first holds every change for you. Balanced lets small changes through. Auto lets agents work by themselves for a while; everything they do can be undone, and a restore point is saved first.">
      <HeldAgents waiting={view?.waiting ?? []} />
      <Block id="agents.mode" titled modified={view !== null && mode !== "balanced"} onReset={() => useAgentMode.getState().setMode("balanced")}>
        <ModeCards />
      </Block>
      {!view && !error && <Wait label="Reading how much agents may do" />}
      {error && (
        <Note tone="danger">
          Could not read how much agents may do: {error}{" "}
          <Button size="sm" onClick={() => void useAgentMode.getState().load()}>
            Try again
          </Button>
        </Note>
      )}
      {view && mode === "autonomous" && (
        <Row id="agents.modeUntil" detail={view.active === "autonomous" ? `On ${untilWords(view.until, Date.now())}` : "Ended: back on Balanced"}>
          <Segmented label="For" value={boxOf(view.until, Date.now())} options={TIME_BOXES.map((b) => ({ id: b.id, label: b.label }))} onChange={(next) => void useAgentMode.getState().setMode("autonomous", next)} />
        </Row>
      )}
      {view && mode === "autonomous" && view.active !== "autonomous" && <Note tone="warning">The time you picked has run out, so agents are on Balanced again. Pick a time above to start another.</Note>}
      <Block
        id="agents.modeProjects"
        titled
        modified={own.length > 0}
        onReset={async () => {
          for (const folder of own) await useAgentMode.getState().setProjectMode(folder, null);
        }}
      >
        {projects.length === 0 ? (
          <Extra>
            <ProjectModes projects={projects} />
          </Extra>
        ) : (
          <ProjectModes projects={projects} />
        )}
      </Block>
      <Row id="agents.review">
        <Button size="sm" icon="review" onClick={() => goFromSettings({ view: "review" })}>
          Review
        </Button>
        <Button size="sm" icon="history" onClick={() => goFromSettings({ view: "history" })}>
          History
        </Button>
      </Row>
      <Extra>
        <p className="kasten-mode-foot">The time you pick covers everything set to Auto, projects included. While it is on, a small icon in the top bar says so and turns it off in one click.</p>
      </Extra>
    </Group>
  );
}
