// What the notes' page and the frame that draws slides say to each other.
// The frame never sees the token and asks nobody but the page: it is given
// the deck's text, and an address for each picture it asks for.

export type ToFrame =
  | { say: "deck"; text: string; references: string; at: number }
  | { say: "picture"; path: string; address: string | null }
  | { say: "go"; to: number };

export type FromFrame =
  /** It is loaded and waits for a deck. */
  | { say: "ready" }
  | { say: "open"; slides: number; width: number; height: number }
  /** The deck cannot be drawn, and why. */
  | { say: "trouble"; why: string }
  | { say: "picture"; path: string }
  /** The slide in front now. */
  | { say: "at"; slide: number };

/** Hears `from`, on this same site, and nobody else. */
export function hear<T extends { say: string }>(from: () => Window | null, heard: (message: T) => void): () => void {
  const take = (event: MessageEvent) => {
    if (event.origin !== location.origin || event.source === null || event.source !== from()) return;
    if (typeof event.data === "object" && event.data !== null && typeof (event.data as T).say === "string") heard(event.data as T);
  };
  addEventListener("message", take);
  return () => removeEventListener("message", take);
}
