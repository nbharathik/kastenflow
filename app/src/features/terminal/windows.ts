// On Windows the emulator has to know how the system wraps lines, which
// changed with a build of Windows 11. The web view tells which Windows it is.

interface Hints {
  platform?: string;
  getHighEntropyValues?(hints: string[]): Promise<{ platformVersion?: string }>;
}

/** From here on the web view says 13 or more: Windows 11. */
const ELEVEN = 13;

const hintsHere = (): Hints | undefined => (navigator as Navigator & { userAgentData?: Hints }).userAgentData;

export const onWindows = (): boolean => hintsHere()?.platform === "Windows";

export async function windowsPty(hints = hintsHere()): Promise<{ backend: "conpty"; buildNumber: number } | null> {
  if (hints?.platform !== "Windows") return null;
  // Not told, it counts as Windows 10, whose lines are left as they are when the window changes its width.
  const { platformVersion = "10" } = (await hints.getHighEntropyValues?.(["platformVersion"]).catch(() => null)) ?? {};
  return { backend: "conpty", buildNumber: parseInt(platformVersion, 10) >= ELEVEN ? 22000 : 19045 };
}
