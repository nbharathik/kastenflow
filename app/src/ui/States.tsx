// Empty and error states: one look. An icon, a title, a plain sentence, and
// one button when there is something to do.

import "./kit.css";

import { Button } from "./Button";
import { Icon, type IconName } from "./Icon";

interface EmptyProps {
  icon: IconName;
  title: string;
  text?: string;
  action?: { label: string; run(): void };
}

export function EmptyState({ icon, title, text, action }: EmptyProps) {
  return (
    <div className="ui-state">
      <Icon name={icon} className="ui-state-icon size-6" />
      <p className="ui-state-title">{title}</p>
      {text && <p className="ui-state-text">{text}</p>}
      {action && (
        <Button size="sm" onClick={action.run}>
          {action.label}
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
