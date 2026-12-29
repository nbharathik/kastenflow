// The first row while a project is being named: its name, Enter, and the
// project is there with the caret in its page. Leaving the field makes it too
// when something was typed, and leaves the person where they went; Escape
// makes none.

import { useRef } from "react";

import { Icon } from "../../../ui/Icon";
import { Kbd } from "../../../ui/Kbd";
import { createProject } from "./create-project";

export function NewProjectRow({ onClose }: { onClose(): void }) {
  const done = useRef(false);
  const finish = (name: string, open: boolean) => {
    if (done.current) return;
    done.current = true;
    onClose();
    if (name.trim()) void createProject(name, open);
  };
  return (
    <div className="kasten-hub-naming">
      <Icon name="project" className="size-4 shrink-0 text-faint" />
      <input
        autoFocus
        type="text"
        aria-label="Project name"
        placeholder="Name of the project"
        spellCheck={false}
        autoComplete="off"
        // Another window coming to the front takes nothing away: the field still has the focus here.
        onBlur={(event) => event.currentTarget !== document.activeElement && finish(event.currentTarget.value, false)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
          event.preventDefault();
          event.stopPropagation();
          finish(event.key === "Enter" ? event.currentTarget.value : "", true);
        }}
      />
      <Kbd keys="Enter" />
    </div>
  );
}
