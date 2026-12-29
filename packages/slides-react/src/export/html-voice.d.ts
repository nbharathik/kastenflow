export const QUIET_MS: number;
export function stepTimes(clicks: readonly number[], steps: number, ms: number): number[];
export interface PageVoice {
  slides: Record<string, { at: number; ms: number; clicks: readonly number[] }>;
  sounds: readonly string[];
}
export function attachVoice(reveal: unknown, host: HTMLElement, voice: PageVoice, loop: boolean, makeSound?: () => HTMLAudioElement): { start(): void; stop(): void; playing(): boolean };
