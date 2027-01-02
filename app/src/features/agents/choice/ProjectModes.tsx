// The projects, each with a rule of its own or the one that holds everywhere.
// The same rows in Settings and in the panel at the side.

import "./choice.css";

import { useEffect, useState } from "react";

import { AGENT_MODES, type AgentMode, type ProjectSummary } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { MODE_NAMES } from "../policy";
import { useAgentMode } from "../store";

const INHERIT = "inherit";

/** The projects that can have a rule of their own: all but the archived ones. */
export function useModeProjects(): ProjectSummary[] {
  const client = useWorkspace((s) => s.client);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  useEffect(() => {
    let live = true;
    client?.projectSummaries().then(
      (found) => live && setProjects(found.filter((p) => !p.archived)),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [client]);
  return projects;
}

export function ProjectModes({ projects }: { projects: readonly ProjectSummary[] }) {
  const view = useAgentMode((s) => s.view);
  if (projects.length === 0) return <p className="kasten-mode-empty">No projects yet. Once you have one, it can be given a mode of its own here.</p>;
  return projects.map((project) => (
    <div key={project.folder} className="kasten-mode-project">
      <span className="kasten-mode-project-name">{project.title}</span>
      <select
        className="ui-field kasten-set-select"
        aria-label={`Agents in ${project.title}`}
        disabled={!view}
        value={view?.projects[project.folder] ?? INHERIT}
        onChange={(e) => void useAgentMode.getState().setProjectMode(project.folder, e.target.value === INHERIT ? null : (e.target.value as AgentMode))}
      >
        <option value={INHERIT}>Same as everything ({MODE_NAMES[view?.mode ?? "balanced"]})</option>
        {AGENT_MODES.map((option) => (
          <option key={option} value={option}>
            {MODE_NAMES[option]}
          </option>
        ))}
      </select>
    </div>
  ));
}
