import { type ReactNode, createContext, useContext, useId, useMemo, useState } from "react";

import { chromeOf, useChromeValue } from "../../chrome/chrome.ts";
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

/** Whether the sections stand without their title and their fold: in a window that holds only the one. */
export const PlainSections = createContext(false);

interface PanelSectionProps {
  /** Names the section for its folded state. */
  id: string;
  title: string;
  children: ReactNode;
}

/**
 * A group of controls under a title with a chevron: pressing the title folds it away, and what is typed in it is never lost.
 */
export function PanelSection({ id, title, children }: PanelSectionProps) {
  const folds = useContext(FoldsContext);
  const [alone, setAlone] = useState(true);
  const open = folds ? !folds.isClosed(id) : alone;
  const body = useId();
  const plain = useContext(PlainSections);

  const toggle = () => {
    if (folds) folds.toggle(id);
    else setAlone(!open);
  };

  if (plain) {
    return (
      <section className="ks-sp-section is-plain" data-section={id} aria-label={title}>
        <div className="ks-sp-section-body">{children}</div>
      </section>
    );
  }
  return (
    <section className="ks-sp-section" data-section={id}>
      <h3 className="ks-sp-section-title">
        <button type="button" className="ks-sp-section-toggle" aria-expanded={open} aria-controls={body} onClick={toggle}>
          <span>{title}</span>
          <Icon name="chevron-down" size={14} />
        </button>
      </h3>
      <div id={body} className="ks-sp-section-body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}
