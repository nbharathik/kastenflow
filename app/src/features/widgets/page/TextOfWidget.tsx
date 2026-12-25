// A widget's own lines, to change as text: for what the settings do not offer,
// and for one that cannot be drawn. What is wrong is said while it is typed;
// it can be kept all the same, as any text of a page can.

import { useEffect, useId, useRef, useState } from "react";

import { Button } from "../../../ui/Button";
import { read } from "../model/read";

export function TextOfWidget({ source, onDone, onCancel }: { source: string; onDone(source: string): void; onCancel(): void }) {
  const [text, setText] = useState(source);
  const said = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    field.current?.focus();
  }, []);
  const problem = read(text).problems[0];
  // A line that is a fence would end the block in the file.
  const fence = /^\s*(?:```|~~~)/m.test(text);
  const done = () => (fence ? undefined : text === source ? onCancel() : onDone(text));
  return (
    <div className="kasten-widget-as-text">
      <textarea
        ref={field}
        value={text}
        rows={Math.min(24, Math.max(4, text.split("\n").length + 1))}
        spellCheck={false}
        aria-label="The widget as text"
        aria-describedby={said}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            done();
          } else if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
      />
      <div className="kasten-widget-as-text-foot">
        <p id={said}>{fence ? "A line of ``` would end the widget. Take it out first." : problem ? `Line ${problem.line + 1}: ${problem.text}` : ""}</p>
        <Button onClick={onCancel}>Cancel</Button>
        <Button tone="primary" disabled={fence} onClick={done}>
          Done
        </Button>
      </div>
    </div>
  );
}
