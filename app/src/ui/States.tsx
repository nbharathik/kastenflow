// Empty and error states: one look. An empty place says in one line what goes
// there and offers one button to begin; a small picture may stand over it.

import "./kit.css";

import type { ReactNode } from "react";

import { Button } from "./Button";
import { Icon, type IconName } from "./Icon";
import { Kbd } from "./Kbd";

interface EmptyProps {
  /** A few plain words with no full stop: "No decks yet", "No page matches". What explains them is `text`. */
  title: string;
  icon?: IconName;
  /** A small drawing in place of the icon. */
  picture?: ReactNode;
  /** A sentence more, only where the words alone would leave a question. */
  text?: string;
  /** `keys` is the key that does the same ("C"); `main` makes it blue, for what stands in the view's bar once there is something. */
  action?: { label: string; run(): void; keys?: string; main?: boolean };
}

export function EmptyState({ title, icon, picture, text, action }: EmptyProps) {
  return (
    <div className="ui-state">
      {picture ? (
        <div className="ui-state-picture" aria-hidden="true">
          {picture}
        </div>
      ) : (
        icon && <Icon name={icon} className="ui-state-icon size-6" />
      )}
      <p className="ui-state-title">{title}</p>
      {text && <p className="ui-state-text">{text}</p>}
      {action && (
        <Button tone={action.main ? "primary" : "secondary"} onClick={action.run}>
          {action.label}
          {action.keys && <Kbd keys={action.keys} />}
        </Button>
      )}
    </div>
  );
}

interface ErrorProps {
  /** What happened. */
  title?: string;
  /** Why, in the words of what failed. */
  message: string;
  /** What is safe: "Your notes are unchanged." */
  safe?: string;
  onRetry?: () => void;
}

export function ErrorState({ title = "Something went wrong", message, safe, onRetry }: ErrorProps) {
  return (
    <div role="alert" className="ui-state is-error">
      <Icon name="alert" className="ui-state-icon size-6" />
      <p className="ui-state-title">{title}</p>
      <p className="ui-state-text">{message}</p>
      {safe && <p className="ui-state-text">{safe}</p>}
      {onRetry && (
        <Button tone="primary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

interface ErrorLineProps {
  /** What happened and why, in one line: "The links could not be read: …". */
  message: string;
  /** What is safe, where a person may wonder. */
  safe?: string;
  /** The one button: "Try again", or what `action` names it. */
  onRetry?: () => void;
  action?: string;
  className?: string;
}

/** The same for a part of a view, such as a panel or a list: a line or two at the left, with its button. */
export function ErrorLine({ message, safe, onRetry, action = "Try again", className = "" }: ErrorLineProps) {
  return (
    <div role="alert" className={`ui-error-line ${className}`}>
      <Icon name="alert" className="ui-error-line-icon size-4" />
      <div className="ui-error-line-text">
        <p>{message}</p>
        {safe && <p>{safe}</p>}
      </div>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          {action}
        </Button>
      )}
    </div>
  );
}
