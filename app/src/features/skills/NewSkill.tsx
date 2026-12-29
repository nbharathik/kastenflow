// Adding a skill, in one dialog with four ways: write it, a page there is,
// examples, or one that is ready.

import { useEffect, useRef } from "react";

import { IconButton } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { Segmented } from "../../ui/Segmented";
import { FromExamples } from "./FromExamples";
import { FromPage } from "./FromPage";
import { ReadySkills } from "./ReadySkills";
import { askSkill, type SkillAsk } from "./request";
import { WriteSkill } from "./WriteSkill";

const WAYS: readonly { value: SkillAsk["what"]; label: string }[] = [
  { value: "write", label: "Write it" },
  { value: "page", label: "From a page" },
  { value: "examples", label: "From examples" },
  { value: "ready", label: "Ready ones" },
];

export function NewSkill({ ask }: { ask: SkillAsk }) {
  const close = () => askSkill(null);
  const head = useRef<HTMLElement>(null);
  // The way is chosen as its button goes down, and the button takes the focus right after: the first field, or the list, takes it a frame later.
  useEffect(() => {
    const frame = requestAnimationFrame(() => head.current?.nextElementSibling?.querySelector<HTMLElement>("input, [data-list-keys]")?.focus());
    return () => cancelAnimationFrame(frame);
  }, [ask.what]);
  return (
    <Modal label="New skill" onClose={close} className="kasten-skill-new">
      <header ref={head}>
        <h2>New skill</h2>
        <Segmented label="How to make it" value={ask.what} choices={WAYS} onChange={(what) => askSkill({ what })} />
        <span className="flex-1" />
        <IconButton icon="close" label="Close" onClick={close} />
      </header>
      {ask.what === "write" && <WriteSkill onDone={close} />}
      {ask.what === "page" && <FromPage onDone={close} />}
      {ask.what === "examples" && <FromExamples />}
      {ask.what === "ready" && <ReadySkills first={ask.id} />}
    </Modal>
  );
}
