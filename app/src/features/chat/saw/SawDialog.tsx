// "What the AI saw": the pages and pieces that went out in one chat, to which
// service and when, newest first. Each opens its page. A page that was hidden
// from AI since is still listed, and marked. Loaded only when it is opened.

import "./saw.css";

import { useId, useMemo, useState } from "react";

import { relativeTime, readableDate } from "../../../lib/dates";
import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import type { IconName } from "../../../ui/icons";
import { Modal } from "../../../ui/Modal";
import { Row } from "../../../ui/Row";
import { RowList } from "../../../ui/RowList";
import { EmptyState } from "../../../ui/States";
import { useListKeys } from "../../../ui/useListKeys";
import { useBoards } from "../../boards/store";
import { useHiddenFromAi } from "../../hidden-from-ai/store";
import { howFrom, useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import { useChat } from "../store";
import { nameOf } from "../transcript";
import { useChatLinks } from "../view/links";
import { whatTheAiSaw, type Piece } from "./pieces";

const ICONS: Record<Piece["kind"], IconName> = { read: "eye", note: "page", cards: "cards", board: "board", tag: "tag", search: "search", deck: "present", slide: "present", diagram: "diagram", latex: "sigma", pdf: "book", attachment: "attach", selection: "quote" };

/** The rows drawn at first, and with each "Show more". */
const PAGE = 100;

function HiddenNow({ path }: { path: string }) {
  if (!useHiddenFromAi(path)) return null;
  return (
    <span className="kasten-saw-hidden" title="No AI sees this page any more. What was sent before cannot be taken back.">
      <Icon name="eye-off" className="size-3.5" />
      Hidden now ·{" "}
    </span>
  );
}

const when = (at: number) => <time title={readableDate(new Date(at).toISOString())}>{relativeTime(at)}</time>;

export default function SawDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const heading = useId();
  const links = useChatLinks();
  const thread = useChat((s) => s.threads[id]);
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const [most, setMost] = useState(PAGE);
  const pieces = useMemo(() => (thread ? whatTheAiSaw(thread) : []), [thread]);
  const shown = useMemo(() => pieces.slice(0, most), [pieces, most]);
  /** The page of a piece while there is one to open: it may be in the trash by now. */
  const pathOf = (piece: Piece) => (piece.path && (!piece.path.endsWith(".md") || noteAt(notes, piece.path)) ? piece.path : null);
  const keys = useListKeys({
    rows: useMemo(() => shown.map((piece) => piece.id), [shown]),
    onOpen(row, event) {
      const piece = shown.find((one) => one.id === row);
      const path = piece && pathOf(piece);
      if (!path) return;
      onClose();
      links.openPath(path, howFrom(event));
    },
  });
  return (
    <Modal labelledBy={heading} onClose={onClose} className="ui-dialog kasten-saw">
      <h2 id={heading} className="ui-dialog-title">
        What the AI saw
      </h2>
      {shown.length === 0 ? (
        <EmptyState icon="eye" title="No pages were sent in this chat" text="Pages you attach and pages the AI reads are listed here." />
      ) : (
        <>
          <p className="kasten-saw-lead">Pages and files that went out in this chat, newest first. Your own messages went too.</p>
          <div className="kasten-saw-rows">
            <RowList label="What the AI saw" keys={keys}>
              {shown.map((piece) => {
                const gone = piece.path !== null && pathOf(piece) === null;
                const title = piece.path ? (gone && piece.label) || nameOf(piece.path, { notes, boards }) : piece.label;
                const detail = [piece.detail, piece.times > 1 ? `${piece.times} times` : "", gone ? "Not in the vault now" : ""].filter(Boolean).join(" · ");
                return (
                  <Row
                    key={piece.id}
                    id={piece.id}
                    title={title}
                    mark={<Icon name={ICONS[piece.kind]} className="size-4" />}
                    detail={
                      <>
                        {piece.path && <HiddenNow path={piece.path} />}
                        {detail}
                      </>
                    }
                    facts={
                      <>
                        <span title={piece.model}>{piece.service}</span>
                        {piece.at !== null && when(piece.at)}
                      </>
                    }
                  />
                );
              })}
            </RowList>
            {pieces.length > most && (
              <Button size="sm" tone="quiet" onClick={() => setMost(most + PAGE)}>
                Show more
              </Button>
            )}
          </div>
        </>
      )}
      <footer className="ui-dialog-foot">
        <Button onClick={onClose}>Close</Button>
      </footer>
    </Modal>
  );
}
