// Watches from beside: it is told now and then which programs run, and when the window says nothing for a while it writes them down.
// It has a thread of its own, so it can still do that when the window hangs. When the window speaks again, the note is taken back.

import { forgetRunning, noteRunning } from "./hang-store";

const SILENCE = 4_000;
let running: string[] = [];
let heard = 0;
let silent = 0;
let noted: string[] | null = null;

const beside = self as unknown as { onmessage: ((e: MessageEvent<string[]>) => void) | null };
beside.onmessage = (e) => {
  running = e.data;
  heard = performance.now();
  silent = 0;
  if (noted) {
    void forgetRunning(noted);
    noted = null;
  }
};

setInterval(() => {
  if (!running.length || noted || performance.now() - heard < SILENCE) return;
  // Twice in a row, so that a computer that slept does not count as a window that hangs.
  if (++silent < 3) return;
  noted = running;
  void noteRunning(noted);
}, 700);
