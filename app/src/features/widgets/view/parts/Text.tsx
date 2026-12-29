import { memo } from "react";

import { InlineMarkdown } from "../../../chat/markdown/Markdown";
import { useWorkspace, type OpenHow } from "../../../workspace/store";
import { namesOf } from "../../model/names";
import { filled, partFigure } from "../../model/results";
import { all, pick } from "../../model/table";
import { useWidget, type PartProps, type WidgetScope } from "../host";

const openTitle = (title: string, how: OpenHow) => void useWorkspace.getState().openTitle(title, how);

/** The words with each value as its own part shows it. Words without a value ask for nothing, so they are not drawn again. */
function wordsOf(words: string, scope: WidgetScope): string {
  if (!words.includes("{")) return words;
  const names = namesOf(scope.root);
  // A sum that has no value yet is a dash; a name nobody has stays as it is written.
  const valueOf = (name: string) => scope.valueOf(name) ?? (names.has(name) ? null : undefined);
  return filled(words, valueOf, (value, name) => partFigure(names.get(name)!, value));
}

/** Words, with the widget's values where a `{name}` stands. */
export const TextPart = memo(function TextPart({ part }: PartProps) {
  const scope = useWidget();
  return (
    <div className="kasten-w-text" data-size={pick(part, "size")}>
      {[part.title, ...all(part, "more")].map((words, i) =>
        words ? (
          <p key={i}>
            <InlineMarkdown text={wordsOf(words, scope)} onOpenTitle={openTitle} />
          </p>
        ) : null,
      )}
    </div>
  );
});
