// A talk with the person's voice: one sound for each slide, with how long it is and when the clicks came. The host keeps them (Kasten in
// the vault, beside the deck's other files); the exported web page plays each with its slide.

/** What was said on one slide. */
export interface VoiceTake {
  /** How long it is, in milliseconds; 0 where that is not known. */
  ms: number;
  /** When each step of the slide came, in milliseconds from the sound's start. */
  clicks?: number[];
}

/** The slides that have a sound, by their id. */
export type VoiceTakes = Readonly<Record<string, VoiceTake>>;

export interface VoiceHost {
  list(deck: string): Promise<VoiceTakes>;
  sound(deck: string, slide: string): Promise<Blob>;
  /** Keeps a sound for a slide in place of the one it had, which can still be found in the history. */
  save(deck: string, slide: string, sound: Blob, take: VoiceTake): Promise<VoiceTakes>;
  remove(deck: string, slide: string): Promise<VoiceTakes>;
}

const TYPES: Record<string, string> = { webm: "audio/webm", ogg: "audio/ogg", m4a: "audio/mp4", mp4: "audio/mp4", mp3: "audio/mpeg", wav: "audio/wav", aac: "audio/aac" };

/** The endings of the sounds a slide can take, for a choice of files. */
export const SOUND_FILES = Object.keys(TYPES).map((ending) => `.${ending}`).join(",");

/** The type of a sound, from its first bytes: a recording's name says nothing of what a browser made. */
export function soundType(bytes: Uint8Array): string {
  const at = (from: number, text: string): boolean => [...text].every((c, i) => bytes[from + i] === c.charCodeAt(0));
  if (bytes[0] === 0x1a && bytes[1] === 0x45) return "audio/webm";
  if (at(0, "OggS")) return "audio/ogg";
  if (at(4, "ftyp")) return "audio/mp4";
  if (at(0, "RIFF")) return "audio/wav";
  if (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xf6) === 0xf0) return "audio/aac";
  return "audio/mpeg";
}

/** The ending a sound's file gets. */
export function endingOf(type: string): string {
  const plain = type.split(";")[0]?.trim() ?? "";
  if (plain === "audio/mp4") return "m4a";
  return Object.entries(TYPES).find(([, known]) => known === plain)?.[0] ?? "webm";
}

/** `0:42`. */
export const lengthText = (ms: number): string => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
