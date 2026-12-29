// A part of the page that stands on its own: when it fails it says so in one
// line, and the others go on.

import { Component, type ErrorInfo, type ReactNode } from "react";

import { Button } from "../../../../ui/Button";

export function SectionError({ words, onRetry }: { words: string; onRetry(): void }) {
  return (
    <p role="alert" className="kasten-hub-problem">
      <span>{words}</span>
      <Button size="sm" onClick={onRetry}>
        Try again
      </Button>
    </p>
  );
}

interface Props {
  /** What the part is, in the middle of a sentence: "The timeline". */
  name: string;
  children: ReactNode;
}

export class SectionBoundary extends Component<Props, { failed: boolean; at: string }> {
  override state = { failed: false, at: this.props.name };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: { at: string }) {
    return props.name === state.at ? null : { failed: false, at: props.name };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`${this.props.name} failed:`, error, info.componentStack);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return <SectionError words={`${this.props.name} could not be shown.`} onRetry={() => this.setState({ failed: false })} />;
  }
}
