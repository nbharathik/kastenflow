import { useCallback, useEffect, useMemo, useState } from "react";

import { relativeTime } from "../../../lib/dates";
import { Button, IconButton } from "../../../ui/Button";
import { Row } from "../../../ui/Row";
import { RowList } from "../../../ui/RowList";
import { useListKeys } from "../../../ui/useListKeys";
import { useWorkspace } from "../../workspace/store";
import { askSlides } from "./asks";
import { canKeepGiven, type GivenVersion, givenVersions, onGiven } from "./given";
import { bringVersionBack, deckFromVersion } from "./keep-acts";

/** What was shown last for each deck, there at once the next time. */
const shown = new Map<string, GivenVersion[]>();

interface Props {
  /** The deck's vault path. */
  deck: string;
  /** Something was done that leaves the list behind: a version is looked at, was brought back, or became a deck. */
  onDone?(): void;
}

/** The versions of a deck that were kept by name, the latest first: look at one, bring it back, or make a deck from it. Nothing while there are none. */
export function GivenVersions({ deck, onDone }: Props) {
  const client = useWorkspace((s) => s.client);
  const [versions, setVersions] = useState(() => shown.get(deck) ?? []);
  const [problem, setProblem] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!client || !canKeepGiven(client)) return;
    try {
      const next = await givenVersions(client, deck);
      shown.set(deck, next);
      setVersions(next);
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  }, [client, deck]);
  useEffect(() => {
    setVersions(shown.get(deck) ?? []);
    void load();
    return onGiven((changed) => void (changed === deck && load()));
  }, [deck, load]);

  const rows = useMemo(() => versions.map((version) => version.id), [versions]);
  const byId = (id: string) => versions.find((version) => version.id === id);
  const look = (id: string) => {
    const version = byId(id);
    if (!version) return;
    // The list may stand in a dialog, which would cover it.
    onDone?.();
    askSlides({ kind: "look", path: deck, version });
  };
  const keys = useListKeys({ rows, onOpen: look, textOf: (id) => byId(id)?.name ?? "" });
  const act = async (what: typeof bringVersionBack, version: GivenVersion) => {
    if (await what(deck, version)) onDone?.();
  };

  if (versions.length === 0 && !problem) return null;
  return (
    <section aria-label="Versions you kept">
      <h2 className="py-1 text-13 font-semibold">
        Versions you kept {versions.length > 0 && <span className="font-normal text-muted">{versions.length.toLocaleString()}</span>}
      </h2>
      {problem && (
        <p role="alert" className="flex items-center gap-2 py-1 text-13">
          The kept versions could not be read: {problem}
          <Button size="sm" onClick={() => void load()}>
            Try again
          </Button>
        </p>
      )}
      {versions.length > 0 && (
        <RowList label="Versions you kept" keys={keys}>
          {versions.map((version) => (
            <Row
              key={version.id}
              id={version.id}
              title={version.name}
              facts={relativeTime(version.at)}
              actions={
                <>
                  <IconButton icon="restore" size="sm" label={`Bring “${version.name}” back`} title="Bring this version back" onClick={() => void act(bringVersionBack, version)} />
                  <IconButton icon="page-plus" size="sm" label={`New deck from “${version.name}”`} title="New deck from it" onClick={() => void act(deckFromVersion, version)} />
                </>
              }
            />
          ))}
        </RowList>
      )}
    </section>
  );
}
