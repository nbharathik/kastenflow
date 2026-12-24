// Empty and error states: one look. An empty place says in one line what goes
// there and offers one button to begin; a small picture may stand over it.

import "./kit.css";

import type { ReactNode } from "react";

import { Button } from "./Button";
import { Icon, type IconName } from "./Icon";
import { Kbd } from "./Kbd";

interface EmptyProps {
  /** One plain line: what goes here, or that nothing was found. */
  title: string;
  icon?: IconName;
  /** A small drawing in place of the icon. */
  picture?: ReactNode;
  /** One more sentence, only where the line alone would leave a question. */
  text?: string;
  /** `keys` is the key that does the same ("C"). */
  action?: { label: string; run(): void; keys?: string };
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
        <Button onClick={action.run}>
          {action.label}
          {action.keys && <Kbd keys={action.keys} />}
        </Button>
      )}
    </div>
  );
}

interface ErrorProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({ title = "Something went wrong", message, onRetry }: ErrorProps) {
  return (
    <div role="alert" className="ui-state is-error">
      <Icon name="alert" className="ui-state-icon size-6" />
      <p className="ui-state-title">{title}</p>
      <p className="ui-state-text">{message}</p>
      {onRetry && (
        <Button tone="primary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
