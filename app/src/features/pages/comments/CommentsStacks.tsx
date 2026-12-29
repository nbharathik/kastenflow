// A page's comments as stacks: one for each section of a page that has
// sections, one for the page as a whole, and one for the comments that lost
// their place, each with "Attach here" to put it back. The column beside a
// sections page and the panel's Comments tab are both this.

import "./comments.css";

import { useEffect, useMemo, useRef, useState } from "react";

import { ErrorLine } from "../../../ui/States";
import { anchorFor, sectionAtOffset, sectionNames, type Words } from "../../annotations/anchor";
import type { CommentAnchor } from "../../../lib/vault/annotation-types";
import { Wait } from "../../../ui/Wait";
import { brief } from "../../annotations/brief";
import { FlipList } from "../../../lib/FlipList";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { partsRenamed, sectionPart, WHOLE_PAGE, type DraftPage } from "./comment-drafts";
import { CommentStack } from "./CommentStack";
import { stacksOf, type PlacedComment } from "./comment-groups";
import type { CommentsEditor, CommentsModel } from "./use-comments";

interface Props {
  model: CommentsModel;
  editor: { current: CommentsEditor | null };
  /** The words selected in the editor, if any. */
  words: Words | null;
  /** The open page's path. */
  path: string;
  /** The pane whose panel this is in, for "Add a comment" to find the field; not for the column. */
  pane?: string | null;
}

export function CommentsStacks({ model, editor, words, path, pane = null }: Props) {
  const { placed, text, error } = model;
  const [showResolved, setShowResolved] = useState(false);
  // Words picked in the stack for the page as a whole can be left out of the comment.
  const [leftOut, setLeftOut] = useState<string | null>(null);
  const stacks = useMemo(() => (placed && text ? stacksOf(placed, text.sections.length) : null), [placed, text]);
  const id = useWorkspace((s) => noteAt(s.notes, path)?.id ?? null);
  const page = useMemo<DraftPage>(() => ({ id, path }), [id, path]);
  const parts = useMemo(() => [WHOLE_PAGE, ...(text && text.sections.length > 1 ? sectionNames(text.sections).map(({ title, nth }) => sectionPart(title, nth)) : [])], [text]);
  // A section given another name keeps what is being written about it.
  const before = useRef({ page, parts });
  useEffect(() => {
    if (before.current.page === page) partsRenamed(page, before.current.parts, parts);
    before.current = { page, parts };
  }, [page, parts]);

  if (error) return <ErrorLine message={`The comments could not be read: ${error}`} safe="They are still in the vault." onRetry={model.again} />;
  if (!stacks || !text) return <Wait className="kasten-comments-empty" label="Reading the comments" />;

  const sections = text.sections.length;
  const several = sections > 1;
  const total = placed?.length ?? 0;
  const resolved = (placed ?? []).filter((item) => item.comment.resolved).length;
  const onShow = (item: PlacedComment) => model.show(item);
  const aboutPage = words && !several && leftOut !== words.quote ? words : null;

  const addOn = (label: string, part: string, anchor: () => CommentAnchor) => ({ label, page, part, parts, onAdd: (body: string) => model.add(body, anchor()) });

  // One added or resolved: the rest of its stack, and the stacks under it, close up.
  const order = (placed ?? []).flatMap(({ comment }) => (showResolved || !comment.resolved ? [comment.id] : [])).join("\n");

  return (
    <FlipList order={order} className="contents">
      {total > 0 && (
        <div className="kasten-comments-top">
          <span>{`${total - resolved} open${resolved > 0 ? `, ${resolved} resolved` : ""}`}</span>
          {resolved > 0 && (
            <button type="button" className="kasten-comments-toggle" aria-pressed={showResolved} onClick={() => setShowResolved((on) => !on)}>
              {showResolved ? "Hide resolved" : "Show resolved"}
            </button>
          )}
        </div>
      )}
      <CommentStack
        title={several ? "Whole page" : "This page"}
        bare={!several && stacks.detached.length === 0}
        items={stacks.page}
        showResolved={showResolved}
        onResolve={(id, done) => void model.resolve(id, done)}
        onShow={onShow}
        add={{
          ...addOn(several ? "Comment on the whole page" : "Comment on this page", WHOLE_PAGE, () => anchorFor(text, aboutPage ? { words: aboutPage } : {})),
          about: aboutPage?.quote ?? null,
          pane,
          onAbout: aboutPage ? () => setLeftOut(aboutPage.quote) : undefined,
        }}
      />
      {several &&
        text.sections.map((section, index) => {
          const here = words && sectionAtOffset(text, words.from) === index ? words : null;
          return (
            <CommentStack
              key={`${index}:${section.title}`}
              number={index + 1}
              title={section.title}
              items={stacks.sections[index] ?? []}
              showResolved={showResolved}
              onGo={() => editor.current?.showSection(index)}
              onResolve={(id, done) => void model.resolve(id, done)}
              onShow={onShow}
              add={{ ...addOn(`Comment on section ${index + 1}, ${section.title}`, parts[index + 1]!, () => anchorFor(text, here ? { words: here } : { section: index })), about: here?.quote ?? null }}
            />
          );
        })}
      {stacks.detached.length > 0 && (
        <CommentStack
          className="is-detached"
          title="Detached"
          note="The words these comments were about are not on the page any more. Select where they belong and attach them there, or resolve them."
          items={stacks.detached}
          showResolved={showResolved}
          onResolve={(id, done) => void model.resolve(id, done)}
          onShow={onShow}
          onAttach={(item) => void model.attach(item.comment.id, anchorFor(text, words ? { words } : { section: editor.current?.caretSection() ?? null }))}
          attachTitle={words ? `Attach to “${brief(words.quote, 40)}”` : several ? "Attach to the section the cursor is in (select words to attach to them)" : "Attach to the whole page (select words to attach to them)"}
        />
      )}
    </FlipList>
  );
}
