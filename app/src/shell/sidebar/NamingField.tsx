// The field for a new project's name, where the project will stand. Enter
// makes it and goes there; a click elsewhere makes it as well, when something
// was typed, and leaves the person where they went; Escape makes none.

import { useRef } from "react";

import { useWorkspace } from "../../features/workspace/store";
import { useShell } from "../../lib/store";
import { focusPageSoon } from "./focus-page";
import { foldSection } from "./open-row";
import { showRow } from "./tree-state";

export function NamingField() {
  const done = useRef(false);
  const finish = (name: string, byKey: boolean) => {
    if (done.current) return;
    done.current = true;
    // It stands where it was typed: a folded section, which opened for the name, stays open.
    if (name.trim()) foldSection("Projects", false);
    useShell.getState().nameProject(false);
    if (!name.trim()) return;
    const { create, openPath, toast } = useWorkspace.getState();
    // A new project starts blank; "/" then "Template…" in its empty page fills it from one.
    void create({ kind: "project", title: name.trim(), template: null }, byKey).then((made) => {
      if (!made) return;
      if (byKey) {
        showRow(made.meta.path);
        focusPageSoon(made.meta.title);
      } else toast(`Created “${made.meta.title}”`, { label: "Open", run: () => openPath(made.meta.path) });
    });
  };
  return (
    <div className="side-naming">
      <input
        autoFocus
        aria-label="Project name"
        placeholder="Name of the project"
        spellCheck={false}
        className="side-field"
        // Another window coming to the front takes nothing away: the field still has the focus here.
        onBlur={(event) => event.currentTarget !== document.activeElement && finish(event.currentTarget.value, false)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
          event.preventDefault();
          event.stopPropagation();
          const field = event.currentTarget;
          const name = event.key === "Enter" ? field.value : "";
          finish(name, true);
          // A new project's page gets the caret; else the keys go on in the tree, which would take a focus that is lost in it.
          if (name.trim()) field.blur();
          else field.closest<HTMLElement>("[data-list-keys]")?.focus({ preventScroll: true });
        }}
      />
    </div>
  );
}
