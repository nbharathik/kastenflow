// What a host gives a deck so that its animations can live: the files in its image store, and which programs may start by themselves.
// Only types: a deck without animations loads nothing of this.

/** An animation of the image store, opened to be played. */
export interface OpenedAnimation {
  /** The whole file: an SVG with the program in it (`readAnimation` reads it). */
  text: string;
  /** The values of the inputs that are files of the host, by the input's name: a table as its text, a picture as a `data:` address. */
  inputs: Record<string, string>;
  /** Whether the program may start by itself: it was written here, or somebody pressed Play on it before. */
  known: boolean;
  /** What a change brings back, so that it is not written over somebody else's. */
  hash: string;
}

/** An animation in a list. */
export interface AnimationEntry {
  path: string;
  title: string;
  description?: string | null;
  width: number;
  height: number;
  steps: number;
}

/** What an animation of the assistant is to be made from. */
export interface AnimationRequest {
  /** What the person asked for, or what the picked things are and say. */
  prompt: string;
  /** The animation to change; a new one when left out. */
  path?: string;
  /** The slide it is for or stands on, and the elements it is about: the picture to change, or what is to be animated. */
  slideId?: string;
  elementIds?: readonly string[];
}

/** What is written: every part that is left out stays as it is. A setting of `null` is taken away. */
export interface AnimationChange {
  code?: string;
  still?: string;
  settings?: Record<string, unknown>;
}

export interface AnimationHost {
  /** Awaited before the first program of the editor's own runs (a ready example): `open` does the same for the files of the host. */
  ready?(): Promise<void>;
  open(path: string): Promise<OpenedAnimation>;
  /** Somebody pressed Play on a program that was not known: it may start by itself from now on. `hash` is what `open` gave with it, so that
   * a program written since, which nobody has seen, is not allowed in its place. */
  allow(path: string, hash: string): Promise<void>;
  /** Calls `onChange` with the paths of files that changed; returns how to stop. */
  watch?(onChange: (paths: string[]) => void): () => void;
  /** The animations the host holds. Left out, the editor offers the ready examples only. */
  list?(): Promise<AnimationEntry[]>;
  /** Keeps a new one and resolves to its path. Left out, the editor offers no animations to insert. */
  create?(animation: { title: string; text: string }): Promise<string>;
  /** Changes a file, as one step of the host's own undo. Refused when it changed since `hash`; resolves to the new hash. */
  change?(path: string, change: AnimationChange, hash?: string): Promise<string>;
  /** Asks the host's assistant to write or change one; it puts the result on the slide itself, through the deck's own tools. */
  ask?(request: AnimationRequest): void;
}
