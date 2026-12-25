// The sessions of late, each with the way to what it changed.

import { lazy, Suspense, useMemo, useState } from "react";

import { Button } from "../../../ui/Button";
import { Modal } from "../../../ui/Modal";
import { sessionSpan } from "../../review/group";
import { Row } from "../../workspace/views/settings/parts";
import type { GuardSession } from "../types";
import { clientName, copyWaits } from "./words";

const ChangesPanel = lazy(() => import("./ChangesPanel").then((m) => ({ default: m.ChangesPanel })));
const CopyReview = lazy(() => import("./CopyReview").then((m) => ({ default: m.CopyReview })));

/** How many are listed; History has them all. */
const SHOWN = 8;

const when = (session: GuardSession): string => {
  const span = sessionSpan(session.started, session.ended ?? session.started);
  if (session.ended === null) return `${span}, still running`;
  if (copyWaits(session)) return `${span}, its changes wait in the copy`;
  return session.cutShort ? `${span}, ended with the app` : span;
};

export function LatelyRows({ sessions }: { sessions: readonly GuardSession[] }) {
  const [open, setOpen] = useState<GuardSession | null>(null);
  const lately = useMemo(() => [...sessions].sort((a, b) => b.started - a.started).slice(0, SHOWN), [sessions]);
  const Panel = open && copyWaits(open) ? CopyReview : ChangesPanel;
  return (
    <>
      {lately.map((session) => (
        <Row key={session.id} label={clientName(session.client)} detail={when(session)}>
          <Button size="sm" aria-label={`Show changes of ${clientName(session.client)}, ${when(session)}`} onClick={() => setOpen(session)}>
            Show changes
          </Button>
        </Row>
      ))}
      {open && (
        <Modal label={`Changes of ${clientName(open.client)}`} onClose={() => setOpen(null)} className="kg-dialog w-[min(100%,720px)]">
          <Suspense fallback={null}>
            <Panel session={open.id} label={clientName(open.client)} running={open.ended === null} takeFocus onClose={() => setOpen(null)} alone />
          </Suspense>
        </Modal>
      )}
    </>
  );
}
