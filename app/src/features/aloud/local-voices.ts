// The voices that read aloud. Only those that work on this computer: a voice
// that is not local sends the words to its maker, so it is never used, and
// with no local voice everything about reading aloud stays out of sight. On
// the start path, so it imports almost nothing.

import { create } from "zustand";

/** A language without its country: `en` of `en-GB`. */
export const baseOf = (lang: string): string => lang.toLowerCase().split(/[-_]/)[0]!;

type SomeVoice = Pick<SpeechSynthesisVoice, "lang" | "localService" | "default" | "name">;

/** Whether this computer has a voice of its own. */
export const useLocalVoices = create<{ any: boolean }>(() => ({ any: false }));
export const canReadAloud = (): boolean => useLocalVoices.getState().any;

const synth = (): SpeechSynthesis | undefined => (typeof window === "undefined" ? undefined : window.speechSynthesis);

/** The voices of this computer now. */
export const localVoices = (): SpeechSynthesisVoice[] => (synth()?.getVoices() ?? []).filter((voice) => voice.localService === true);

/** The voice for `lang`: this very language, else the same one from elsewhere (British for American), else the computer's usual. */
export function voiceFor<V extends SomeVoice>(voices: readonly V[], lang: string): V | null {
  const local = voices.filter((voice) => voice.localService === true);
  const usual = (list: readonly V[]) => list.find((voice) => voice.default) ?? list[0];
  const tag = (voice: V) => voice.lang.toLowerCase().replace("_", "-");
  return usual(local.filter((v) => tag(v) === lang.toLowerCase())) ?? usual(local.filter((v) => baseOf(v.lang) === baseOf(lang))) ?? usual(local) ?? null;
}

/** Keeps `useLocalVoices` right: many web views learn their voices a while after they start. Returns how to stop. */
export function watchLocalVoices(): () => void {
  const look = () => {
    const any = localVoices().length > 0;
    if (any !== canReadAloud()) useLocalVoices.setState({ any });
    // The bar over picked words is no part of React: its button shows by this (aloud-mark.css).
    document.documentElement.toggleAttribute("data-aloud", any);
  };
  look();
  const voices = synth();
  voices?.addEventListener?.("voiceschanged", look);
  return () => voices?.removeEventListener?.("voiceschanged", look);
}
