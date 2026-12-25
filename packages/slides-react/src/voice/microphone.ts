// The microphone, while a slide is recorded: how loud it is, and a recording that can wait and go on. The sound goes nowhere but to
// whoever asked for the recording, and the microphone is let go of as soon as the switch is off.

export interface Recording {
  /** How long it is so far, without the time it waited. */
  ms(): number;
  pause(): void;
  resume(): void;
  /** Ends it and gives the sound. */
  stop(): Promise<{ sound: Blob; ms: number }>;
}

export interface Microphone {
  /** How loud it is now, from 0 to 1. */
  level(): number;
  record(): Recording;
  close(): void;
}

/** Best first: the one every browser and phone plays, then the ones a browser may have in its place. */
const KINDS = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"];

/** Why there is no recording, and what to do in its place. */
export function whyNoVoice(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotFoundError") return "No microphone was found. Plug one in and switch this on again.";
  if (name === "NotReadableError") return "Another program is using the microphone. Close it and switch this on again.";
  return "This window may not use the microphone. You can give each slide a sound file in Slideshow options, Your voice.";
}

function record(stream: MediaStream): Recording {
  const type = KINDS.find((kind) => MediaRecorder.isTypeSupported(kind));
  const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 96_000 });
  const parts: Blob[] = [];
  let before = 0;
  let from: number | null = performance.now();
  const ms = (): number => before + (from === null ? 0 : performance.now() - from);
  const wait = (): void => {
    before = ms();
    from = null;
  };
  recorder.addEventListener("dataavailable", (event) => void (event.data.size > 0 && parts.push(event.data)));
  recorder.start();
  return {
    ms,
    pause() {
      if (recorder.state !== "recording") return;
      wait();
      recorder.pause();
    },
    resume() {
      if (recorder.state !== "paused") return;
      from = performance.now();
      recorder.resume();
    },
    stop: () =>
      new Promise((done) => {
        wait();
        const give = (): void => done({ sound: new Blob(parts, { type: recorder.mimeType || type || "audio/webm" }), ms: before });
        // Unplugged in the middle: what there is has been given already.
        if (recorder.state === "inactive") return give();
        recorder.addEventListener("stop", give, { once: true });
        recorder.stop();
      }),
  };
}

/** Asks for the microphone. Fails where there is none, or where the person or the system says no. */
export async function openMicrophone(): Promise<Microphone> {
  const media = (navigator as { mediaDevices?: MediaDevices }).mediaDevices;
  if (!media || typeof MediaRecorder === "undefined") throw new Error("no recording here");
  const stream = await media.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const context = new AudioContext();
  void context.resume().catch(() => {});
  const listen = context.createAnalyser();
  listen.fftSize = 1024;
  context.createMediaStreamSource(stream).connect(listen);
  const samples = new Uint8Array(listen.fftSize);
  return {
    level() {
      listen.getByteTimeDomainData(samples);
      let most = 0;
      for (const sample of samples) most = Math.max(most, Math.abs(sample - 128) / 128);
      // Speech is mostly in the lowest fifth: drawn as the ear hears it.
      return Math.min(1, Math.sqrt(most));
    },
    record: () => record(stream),
    close() {
      for (const track of stream.getTracks()) track.stop();
      void context.close().catch(() => {});
    },
  };
}
