import { type ReactNode, createContext, useContext, useId, useMemo, useRef, useState } from "react";

import { chromeOf, useChromeValue } from "../../chrome/chrome.ts";
import { useFoldGlide } from "../../fold-glide.ts";
import type { EditorUi } from "../../ui-state.ts";
import { Icon } from "../../ui/Icon.tsx";
import "./format.css";

/** Which sections the person folded away. Kept above the sections, so a section that leaves and comes back finds itself as it was. */
export interface Folds {
  isClosed(id: string): boolean;
  toggle(id: string): void;
}

const FoldsContext = createContext<Folds | null>(null);

/**
 * The fold state for a group of sections, kept in this browser (the chrome's): a section folded stays folded the next time, in this
 * deck and in any other. The ones named start folded away until the person opens them.
 */
export function useFolds(ui: EditorUi, startClosed: readonly string[] = []): Folds {
  const folds = useChromeValue(ui, (state) => state.folds);
  const chrome = chromeOf(ui);
  const start = startClosed.join(",");
  return useMemo(
    () => ({
      isClosed: (id) => folds[id] ?? start.split(",").includes(id),
      toggle: (id) => chrome.toggleFold(id, start.split(",").includes(id)),
    }),
    [folds, chrome, start],
  );
}

export function FoldsProvider({ folds, children }: { folds: Folds; children: ReactNode }) {
  return <FoldsContext value={folds}>{children}</FoldsContext>;
}

interface PanelSectionProps {
  /** Names the section for its folded state. */
  id: string;
  title: string;
  children: ReactNode;
}

/**
 * A group of controls under a title with a chevron: pressing the title folds it away. The sections under it slide to their new places
 * over the `--ks-base` time (not at all where motion is off), and what is typed in it is never moved or lost.
 */
export function PanelSection({ id, title, children }: PanelSectionProps) {
  const folds = useContext(FoldsContext);
  const [alone, setAlone] = useState(true);
  const open = folds ? !folds.isClosed(id) : alone;
  const body = useId();
  const section = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useFoldGlide(section, content, open);

  const toggle = () => {
    if (folds) folds.toggle(id);
    else setAlone(!open);
  };

  return (
    <section ref={section} className="ks-sp-section" data-section={id}>
      <h3 className="ks-sp-section-title">
        <button type="button" className="ks-sp-section-toggle" aria-expanded={open} aria-controls={body} onClick={toggle}>
          <span>{title}</span>
          <Icon name="chevron-down" size={14} />
        </button>
      </h3>
      <div id={body} ref={content} className="ks-sp-section-body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}
