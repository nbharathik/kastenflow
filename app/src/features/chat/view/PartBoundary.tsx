// A part of a chat that fails while it draws shows its own words instead,
// with a way to try again, and the rest of the chat stays. It is tried afresh
// as soon as what it draws changes: the next piece of an answer may well draw.

import { Component, type ReactNode } from "react";

import { Button } from "../../../ui/Button";
import { answerText, type Message } from "../thread";

interface Props {
  /** What is drawn; another one is tried afresh. */
  of: unknown;
  /** What to call it in the sentence that says it could not be drawn: "message", "plan". */
  name: string;
  /** Its words, shown as they are. */
  words?: () => string;
  children: ReactNode;
}

interface State {
  failed: boolean;
  of: unknown;
}

/** The words of a message, or none when even those cannot be read. */
export function plainWords(message: Message): string {
  try {
    return message.role === "user" ? message.text : answerText(message);
  } catch {
    return "";
  }
}

export class PartBoundary extends Component<Props, State> {
  override state: State = { failed: false, of: this.props.of };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.of === state.of ? null : { failed: false, of: props.of };
  }

  override componentDidCatch(error: unknown): void {
    console.error(`A chat's ${this.props.name} could not be drawn:`, error);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    const { name, words } = this.props;
    const said = words?.() ?? "";
    return (
      <div className="kasten-chat-broken" role="group" aria-label={`A ${name} that could not be drawn`}>
        {said && <p>{said}</p>}
        <div>
          <span>{said ? `This ${name} could not be drawn, so its words are shown as they are.` : `This ${name} could not be drawn.`}</span>
          <Button size="sm" onClick={() => this.setState({ failed: false })}>
            Try again
          </Button>
        </div>
      </div>
    );
  }
}
