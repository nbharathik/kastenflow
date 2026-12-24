// The two ends of the line between the page and its worker: a call goes over
// with a number, and its answer comes back with the same one.

import type { Library } from "./library";

type Calls = Pick<Library, "open" | "setTree" | "add" | "addSent" | "settle" | "page" | "embed" | "search" | "destroy">;
export type Engine = { [K in keyof Calls]: Calls[K] };

interface Call {
  id: number;
  name: keyof Calls;
  given: unknown[];
}
type Answer = { id: number; value: unknown } | { id: number; failed: string };

const NAMES = new Set<string>(["open", "setTree", "add", "addSent", "settle", "page", "embed", "search", "destroy"]);

interface Port {
  postMessage(message: unknown): void;
  addEventListener(type: "message", heard: (event: MessageEvent) => void): void;
}

/** Answers the calls that arrive, one after the other, so that no two change the notes at once. */
export function serve(port: Port, library: Engine): void {
  let last: Promise<unknown> = Promise.resolve();
  port.addEventListener("message", (event) => {
    const { id, name, given } = event.data as Call;
    if (!NAMES.has(name)) return;
    last = last.then(async () => {
      try {
        const value: unknown = await (library[name] as (...given: unknown[]) => Promise<unknown>).apply(library, given);
        port.postMessage({ id, value } satisfies Answer);
      } catch (error) {
        port.postMessage({ id, failed: error instanceof Error ? error.name : "Error" } satisfies Answer);
      }
    });
  });
}

/** The worker's library, called from the page. */
export function connect(port: Port): Engine {
  const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  let next = 0;
  port.addEventListener("message", (event) => {
    const answer = event.data as Answer;
    const caller = waiting.get(answer.id);
    waiting.delete(answer.id);
    if ("failed" in answer) caller?.reject(new Error(`The notes could not be read (${answer.failed})`));
    else caller?.resolve(answer.value);
  });
  const call = (name: string) => (...given: unknown[]) =>
    new Promise<unknown>((resolve, reject) => {
      const id = ++next;
      waiting.set(id, { resolve, reject });
      port.postMessage({ id, name, given });
    });
  return Object.fromEntries([...NAMES].map((name) => [name, call(name)])) as unknown as Engine;
}
