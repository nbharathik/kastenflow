// The quiet line under the title of a page that is a skill: that it is one,
// its switch, and the way to try it.

import type { NoteMeta } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { switchSkills, trySkill } from "./changes";
import { skillOf } from "./model";
import { SkillSwitch } from "./SkillSwitch";

export default function SkillMark({ note }: { note: NoteMeta }) {
  const { title, on, path } = skillOf(note);
  return (
    <div className="kasten-page-column kasten-skill-mark">
      <SkillSwitch title={title} on={on} onSwitch={(to) => void switchSkills([path], to)} />
      <button type="button" onClick={() => useWorkspace.getState().go({ view: "skills" })}>
        Skill
      </button>
      <span>{on ? "Your AI follows this page" : "Switched off: no AI follows it"}</span>
      {on && (
        <button type="button" onClick={() => void trySkill(path)}>
          Try it
        </button>
      )}
    </div>
  );
}
