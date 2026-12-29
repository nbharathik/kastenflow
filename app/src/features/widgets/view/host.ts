// What a widget's parts are given by whatever shows them: the page's editor,
// the chat, or a page that is only looked at. A part never writes by itself;
// it asks the host.

import { createContext, useContext } from "react";

import type { Env } from "../model/sums";
import type { Changes, Part, PartPath, Value } from "../model/types";

export interface WidgetHost {
  /** `page`: in a page that keeps it. `chat`: in an answer, which keeps nothing until it is added to a page. */
  place: "page" | "chat";
  /** Whether its values can be changed here. In the chat they can, for as long as the answer is shown. */
  editable: boolean;
  /** Whether a form in it can be filled in: in a page, also one shown inside another, but not in an old version or an answer. */
  fills?: boolean;
  /** Opens its settings, where there are any here. */
  settings?(): void;
  /** The page it stands in; null in the chat and in a draft. */
  pagePath: string | null;
  /** The page's Markdown as it is now, without its frontmatter; empty where there is no page. */
  pageBody(): string;
  /** Changes one part's settings. `gather`: one of many quick changes (a counter's clicks, a slider's drag), which are one step for Undo. */
  change(path: PartPath, changes: Changes, how?: { gather?: boolean }): void;
  /** The whole widget, for a change of its lines as a whole (adding a row, a part). */
  source(): string;
  replace(source: string): void;
}

export interface WidgetScope {
  host: WidgetHost;
  root: Part;
  /** The value behind each name, worked out again whenever one changes; `problem` says why a sum has none. */
  valueOf(name: string): Value | undefined;
  /** The value of the part at `path`, or why it has none. */
  resultOf(path: PartPath): { value: Value } | { problem: string } | undefined;
  /** The rest of the widget, for a table that works out its columns with values from outside it. */
  outer: Omit<Env, "today">;
  /** A part tells what it found in the vault or is showing (a number's answer, a table's rows as columns), for the sums. */
  tell(path: PartPath, value: Value | Readonly<Record<string, Value>>): void;
}

export const WidgetContext = createContext<WidgetScope | null>(null);

/** The widget a part is drawn in. */
export function useWidget(): WidgetScope {
  const scope = useContext(WidgetContext);
  if (!scope) throw new Error("A part is drawn inside a widget");
  return scope;
}

/** What every part's component takes; each is memoised and drawn from its part alone. */
export interface PartProps {
  part: Part;
}
