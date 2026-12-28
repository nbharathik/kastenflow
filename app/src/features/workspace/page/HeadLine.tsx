// One line at the top of a page, the same for everything that stands there:
// its properties, its tags and a project's home. An icon and a name at the
// same places, then what is in it. The whole line folds and unfolds what it
// stands for, and its arrow is always in sight. A line with nothing to unfold
// has no arrow, and its icon stands where the others' do.

import "./head-line.css";

import type { ReactNode, Ref } from "react";

import { Icon } from "../../../ui/Icon";
import type { IconName } from "../../../ui/icons";

interface HeadLineProps {
  icon: IconName;
  name: string;
  /** Whether what it stands for shows under it. */
  open?: boolean;
  /** Folds or unfolds it; without it the line only holds what is in it. */
  onFold?: () => void;
  /** The button that folds it. */
  button?: Ref<HTMLButtonElement>;
  /** What the folded line says, in words. */
  says?: string;
  /** Its first values, or what is changed in the line itself. */
  children?: ReactNode;
  /** At the end: what can be done with what is under it. */
  end?: ReactNode;
}

export function HeadLine({ icon, name, open, onFold, button, says, children, end }: HeadLineProps) {
  const face = (
    <span className="kasten-head-name">
      <Icon name={icon} className="size-4" />
      {name}
    </span>
  );
  return (
    <div className="kasten-head-line">
      {onFold ? (
        <button ref={button} type="button" className="kasten-head-fold" aria-expanded={open} aria-label={name} aria-description={says} onClick={onFold}>
          <Icon name="chevron" className="kasten-head-arrow size-3.5" />
          {face}
          {children && <span className="kasten-head-values">{children}</span>}
        </button>
      ) : (
        <>
          {face}
          {children}
        </>
      )}
      {end && <span className="kasten-head-end">{end}</span>}
    </div>
  );
}
