import "./talk-day.css";

import { useState } from "react";

import { daysBetween } from "../../../lib/dates";
import { useToday } from "../../../lib/use-today";
import type { DeckInfo } from "../../../lib/vault/types";
import { Button } from "../../../ui/Button";
import { useWorkspace } from "../../workspace/store";
import { nameGiven } from "./deeds";
import { givenTalks, type Talk, useTalkFacts } from "./facts";
import { givenName } from "./words";

/** A talk is asked about from the day after for so many days: later nobody knows which version it was. */
const ASKED_FOR = 7;
/** Answers kept for a vault: far more than there are talks in that time. */
const MOST = 50;

const keyOf = (vault: string) => `kasten.slides.asked:${vault}`;
/** A deck given on another day is another question. */
const idOf = ({ id, talk }: Talk) => `${id}@${talk.day}`;

function answered(vault: string): string[] {
  try {
    const kept = JSON.parse(localStorage.getItem(keyOf(vault)) ?? "[]") as unknown;
    return Array.isArray(kept) ? kept.filter((one) => typeof one === "string") : [];
  } catch {
    return [];
  }
}

interface Props {
  decks: readonly DeckInfo[];
  /** Keeps the version under this name. Without it the version gets the name in the deck's history. */
  onKeep?(deck: DeckInfo, name: string): Promise<unknown> | void;
}

/** The day after a talk, one quiet question: whether the slides as they were given should be kept. Asked once; either answer is the last word. */
export function KeepGiven({ decks, onKeep }: Props) {
  const client = useWorkspace((s) => s.client);
  const vault = client?.label ?? null;
  const { vault: of, facts } = useTalkFacts();
  const today = useToday();
  const [, setSaid] = useState(0);
  const [busy, setBusy] = useState(false);
  if (!client || vault === null || of !== vault || (!onKeep && client.kind === "preview")) return null;
  const done = answered(vault);
  const talk = givenTalks(decks, facts, today).find((one) => daysBetween(one.talk.day, today) <= ASKED_FOR && !done.includes(idOf(one)));
  if (!talk) return null;

  const answer = () => {
    try {
      localStorage.setItem(keyOf(vault), JSON.stringify([...answered(vault), idOf(talk)].slice(-MOST)));
    } catch {
      // Then it is asked once more another time.
    }
    setSaid((n) => n + 1);
  };
  const keep = async () => {
    setBusy(true);
    const { toast } = useWorkspace.getState();
    try {
      await (onKeep ? onKeep(talk.info, givenName(talk.talk)) : nameGiven(talk));
      answer();
      toast(`Kept the version of “${talk.info.title}” you gave`);
    } catch (error) {
      toast(`Not kept: ${error instanceof Error ? error.message : String(error)}`, "failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div role="group" aria-label={`The talk “${talk.info.title}”`} className="td-ask">
      <span>
        Keep the version of <b>{talk.info.title}</b> you gave?
      </span>
      <Button size="sm" disabled={busy} onClick={() => void keep()}>
        Keep it
      </Button>
      <Button size="sm" tone="quiet" disabled={busy} onClick={answer}>
        No
      </Button>
    </div>
  );
}
