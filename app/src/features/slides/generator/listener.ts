// What an agent asks of the window for code pictures: run the code of a picture, and (before agent-written code runs for a deck that
// is not allowed) ask the person. The app sends these as events and waits for the answer; the window answers each one and never
// throws, so the app hears why when something fails.

import { listen } from "@tauri-apps/api/event";
import { useEffect } from "react";

import { inTauri } from "../../../lib/api";
import type { CheckJob } from "../../animations/check-for-agents";
import type { RunJob } from "./answer";
import { type AskRequest, useGeneratorAsk } from "./ask-state";
import { answerApp } from "./backend";

/** The event the app asks for code to be run with, and the one that asks the person to allow it. */
export const RUN_EVENT = "kasten://run-generator";
export const ASK_EVENT = "kasten://allow-generator";
/** The event the app asks for an animation to be checked with. */
export const CHECK_EVENT = "kasten://check-animation";

/** What the app sends with the question. */
type AskJob = AskRequest;

/** The sandbox loads with the first code to run; if it cannot, the app is told why, as for any other failure. */
async function run(job: RunJob): Promise<void> {
  try {
    await (await import("./answer")).answerRunJob(job);
  } catch {
    // If even telling fails, the job times out on the app's side.
    await answerApp(job.id, { error: "This window could not load what runs the code" }).catch(() => {});
  }
}

/** Answers the app's requests to run code, and shows its questions, for as long as the window is there. */
export function useRunGeneratorsForAgents(): void {
  useEffect(() => {
    if (!inTauri()) return;
    let gone = false;
    const stops: (() => void)[] = [];
    const keep = (unlisten: () => void) => (gone ? unlisten() : void stops.push(unlisten));
    void listen<RunJob>(RUN_EVENT, (event) => void run(event.payload)).then(keep);
    void listen<AskJob>(ASK_EVENT, (event) => useGeneratorAsk.getState().push(event.payload)).then(keep);
    // Loaded with the first question: most windows are never asked one.
    void listen<CheckJob>(CHECK_EVENT, (event) => void import("../../animations/check-for-agents").then((it) => it.answerCheck(event.payload), (err: unknown) => answerApp(event.payload.id, { error: String(err) }))).then(keep);
    return () => {
      gone = true;
      for (const stop of stops) stop();
    };
  }, []);
}
