// The last line of a list, or the last card of a gallery: "New", which turns
// into a field. In a group the "+" of its header opens the field, and there is
// no line before. Enter makes the page and the field stays, empty, for the next
// one; Esc closes it. Above it stand the pages typed that are not there yet.

import { useEffect, useRef, type ClipboardEvent } from "react";

import { Icon } from "../../../../ui/Icon";
import { IconButton } from "../../../../ui/Button";
import { leftEmpty } from "../../../../ui/last-input";
import type { ListKeys } from "../../../../ui/useListKeys";
import { titlesIn, type Typing, type Waiting } from "./use-typing";

interface FieldProps {
  head: string;
  /** The group it makes pages in, for screen readers. */
  group?: string;
  typing: Typing;
  keys: ListKeys;
}

export function NewField({ head, group, typing, keys }: FieldProps) {
  const field = useRef<HTMLInputElement>(null);
  const { text, waiting, fresh } = typing;
  // The page just made pushed the field down: both stay in view.
  useEffect(() => {
    field.current?.closest("[data-new]")?.scrollIntoView({ block: "nearest" });
  }, [waiting, fresh]);
  const send = (titles: readonly string[]) => {
    typing.write("");
    typing.send(titles, head);
  };
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text/plain");
    if (titlesIn(pasted).length < 2) return;
    event.preventDefault();
    const { selectionStart, selectionEnd } = event.currentTarget;
    send(titlesIn(text.slice(0, selectionStart ?? text.length) + pasted + text.slice(selectionEnd ?? text.length)));
  };
  return (
    <input
      ref={field}
      // Come back to with a title half written, the focus stays where it is.
      autoFocus={!typing.back}
      className="kasten-newline-field"
      aria-label={group ? `Title of a new page in ${group}` : "Title of a new page"}
      placeholder="Type the next one, then Enter"
      value={text}
      onChange={(event) => typing.write(event.target.value)}
      onPaste={onPaste}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") {
          event.preventDefault();
          if (text.trim()) send([text.trim()]);
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          typing.close();
          keys.focus();
        }
      }}
      onBlur={(event) => leftEmpty(event.currentTarget, () => typing.close(true))}
    />
  );
}

/** What stands in for a page that is being made, or was refused while other words were in the field. */
export function WaitingWords({ line, typing }: { line: Waiting; typing: Typing }) {
  return (
    <>
      <span className="kasten-waiting-title">{line.title}</span>
      {line.refused && (
        <span className="kasten-waiting-refused">
          Not added
          <button type="button" className="kasten-waiting-again" onClick={() => typing.again(line)}>
            Try again
          </button>
          <IconButton icon="close" size="sm" label={`Let go of ${line.title}`} title="Let go of it" onClick={() => typing.forget(line)} />
        </span>
      )}
    </>
  );
}

interface NewLineProps extends FieldProps {
  /** Opens the field from "New". Without it the field shows only where it was asked for, by the "+" of its group. */
  onOpen?(head: string): void;
  /** It slides with the rows of its list. Not on a board, which takes everything that slides for a card. */
  glides?: boolean;
}

/** The list's own: the lines on their way, then "New". */
export function NewLine({ onOpen, glides = false, ...field }: NewLineProps) {
  const { head, typing } = field;
  return (
    <>
      {typing.waiting
        .filter((line) => line.head === head)
        .map((line) => (
          <div key={line.key} role="row" className="kasten-newline is-waiting">
            <span role="gridcell" className="kasten-newline-cell">
              <Icon name="page" className="size-4" />
              <WaitingWords line={line} typing={typing} />
            </span>
          </div>
        ))}
      {(onOpen || typing.at === head) && (
        <div role="row" data-new="" data-flip={glides ? `new ${head}` : undefined} className="kasten-newline">
          <span role="gridcell" className="kasten-newline-cell">
            {typing.at === head ? (
              <>
                <Icon name="plus" className="size-4" />
                <NewField {...field} />
              </>
            ) : (
              <button type="button" className="kasten-newline-button" aria-label="New page" onClick={() => onOpen?.(head)}>
                <Icon name="plus" className="size-4" />
                New
              </button>
            )}
          </span>
        </div>
      )}
    </>
  );
}
