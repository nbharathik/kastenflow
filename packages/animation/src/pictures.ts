// Everything an export needs from an animation: the still of a moment, one picture for each step, and a film. All of them come from
// the same drawing of a moment that a show uses, moment by moment and never by filming the screen, so a slow computer gives the same
// pictures as a fast one.

import { type Fault, type FrameFont, type Player, type PlayerOptions, type PlayerState, type Moment, type Answer, createPlayer, frameFonts, whenReady } from "./player";
import { type AnimationFile, drawnFrom } from "./file";
import { ColourCount, GifWriter } from "./film/gif";
import { type Film, mp4, type Packed, webm } from "./film/boxes";
import { type AnimationTheme, LIGHT } from "./theme";

export interface PictureOptions {
  /** The inputs' values, when the file names files of the vault for them. */
  inputs?: Record<string, unknown>;
  theme?: AnimationTheme;
  signal?: AbortSignal;
}

/** Runs an animation where nobody sees it, hands it to `work`, and takes it away again whatever happens. */
export async function withPlayer<T>(file: AnimationFile, options: PictureOptions & Pick<PlayerOptions, "onState">, work: (player: Player, state: PlayerState) => Promise<T>): Promise<T> {
  const holder = document.createElement("div");
  holder.setAttribute("aria-hidden", "true");
  holder.inert = true;
  // In sight, so that the browser does not put it to sleep, and invisible.
  holder.style.cssText = `position:fixed;left:0;top:0;width:${file.width}px;height:${file.height}px;opacity:0;pointer-events:none;z-index:-1;overflow:hidden;contain:strict`;
  document.body.appendChild(holder);
  const player = createPlayer({ holder, file, inputs: options.inputs ?? inputValues(file), theme: options.theme, onState: options.onState });
  const stop = () => player.close();
  options.signal?.addEventListener("abort", stop);
  try {
    return await work(player, await whenReady(player, options.signal));
  } catch (error) {
    if (options.signal?.aborted) throw new DOMException("Stopped", "AbortError");
    throw error;
  } finally {
    options.signal?.removeEventListener("abort", stop);
    player.close();
    holder.remove();
  }
}

/** What a program is given for its inputs: numbers as numbers, everything else as it is written. */
export function inputValues(file: AnimationFile, assets: Record<string, string> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const { name, kind, value, asset } of file.settings.inputs ?? []) {
    const words = value ?? (asset !== undefined ? assets[asset] : undefined);
    if (words !== undefined) out[name] = kind === "number" ? Number(words) || 0 : words;
  }
  return out;
}

export const stepEnd = (state: PlayerState, step: number): Moment => ({ step, time: state.steps[step]?.seconds ?? 0 });

/** The moment the still shows when nobody chose one: the end of the step with the most to see, the later of two alike. */
export async function bestMoment(player: Player, state: PlayerState): Promise<Moment> {
  let best: Moment = stepEnd(state, 0);
  let most = -1;
  for (let step = 0; step < state.steps.length; step++) {
    const at = stepEnd(state, step);
    // What goes on by itself is best seen on its way.
    if (state.endless && step === state.steps.length - 1) at.time *= state.steps.length > 1 ? 0.5 : 0.35;
    const { report } = await player.ask(["report"], at);
    if ((report?.seen ?? 0) >= most) [best, most] = [at, report?.seen ?? 0];
  }
  return best;
}

// --- From SVG to pixels ------------------------------------------------------------------------------------------------------------------------
let letters: Promise<string> | null = null;
let lettersOf: Promise<FrameFont[]> | null = null;
/** The fonts written into a style sheet: an SVG shown as a picture can use no others. */
function fontCss(): Promise<string> {
  const from = frameFonts();
  if (letters && lettersOf === from) return letters;
  lettersOf = from;
  letters = from.then((fonts) =>
    fonts
      .map(({ family, weight, style, range, data }) => {
        const bytes = new Uint8Array(data);
        let text = "";
        for (let i = 0; i < bytes.length; i += 32_768) text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
        return `@font-face{font-family:${JSON.stringify(family)};font-weight:${weight};font-style:${style ?? "normal"};src:url(data:font/woff2;base64,${btoa(text)})${range ? `;unicode-range:${range}` : ""}}`;
      })
      .join(""),
  );
  return letters;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((done, failed) => {
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = () => failed(new Error("The picture could not be drawn."));
    image.src = url;
  });
}

/** Paints the inside of an SVG on a canvas. `paper` is the colour behind it, or nothing for a clear one. */
export async function paint(canvas: HTMLCanvasElement, svg: string, size: { width: number; height: number }, paper: string | null): Promise<void> {
  const css = /<(?:text|foreignObject)\b/.test(svg) ? await fontCss() : "";
  const whole = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${size.width} ${size.height}">${css ? `<style>${css}</style>` : ""}${svg}</svg>`;
  const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(whole)}`);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (paper) {
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
}
const canvasOf = (width: number, height: number): HTMLCanvasElement => Object.assign(document.createElement("canvas"), { width: Math.round(width), height: Math.round(height) });
export const toBlob = (canvas: HTMLCanvasElement, type = "image/png"): Promise<Blob> => new Promise((done, failed) => canvas.toBlob((blob) => (blob ? done(blob) : failed(new Error("The picture could not be made."))), type));

/** The picture as SVG that stands anywhere: with its paper, and as pixels where the program drew a page or a canvas of its own. */
async function standing(answer: Answer, file: AnimationFile, theme: AnimationTheme): Promise<string> {
  if (answer.svg === undefined) throw new Error("The picture is too large.");
  const paper = `<rect id="paper" width="${file.width}" height="${file.height}" fill="${theme.background}"/>`;
  if (answer.plain) return `${paper}\n${answer.svg}`;
  for (const scale of [2, 1.5, 1]) {
    const canvas = canvasOf(file.width * scale, file.height * scale);
    await paint(canvas, answer.svg, file, null);
    const url = canvas.toDataURL("image/png");
    if (url.length < 3_000_000 || scale === 1) return `${paper}\n<image width="${file.width}" height="${file.height}" href="${url}"/>`;
  }
  throw new Error("The picture is too large.");
}

export interface Picture extends Moment {
  /** The inside of the SVG. */
  svg: string;
}

/** Draws one moment of an animation that runs already. */
export async function pictureAt(player: Player, file: AnimationFile, theme: AnimationTheme = LIGHT, at?: Moment): Promise<Picture> {
  const answer = await player.ask(["still"], at);
  return { step: answer.step, time: answer.time, svg: await standing(answer, file, theme) };
}

/**
 * The still of an animation, ready for its file: `editAnimation(text, { still: s.still, settings: s.settings })`. Without a moment it is
 * the one the file's still has now, or the best one.
 */
export async function stillOf(file: AnimationFile, options: PictureOptions & { at?: Moment } = {}): Promise<{ still: string; settings: { still: { of: string; step: number; time: number }; steps: AnimationFile["settings"]["steps"] }; state: PlayerState }> {
  return withPlayer(file, options, async (player, state) => {
    const kept = file.settings.still;
    const known = kept && kept.step < state.steps.length ? { step: kept.step, time: Math.min(kept.time, state.steps[kept.step]!.seconds) } : null;
    const picture = await pictureAt(player, file, options.theme, options.at ?? known ?? (await bestMoment(player, state)));
    return {
      still: picture.svg,
      settings: { still: { of: await drawnFrom(file), step: picture.step, time: Math.round(picture.time * 1000) / 1000 }, steps: stepsFor(state) },
      state: player.state,
    };
  });
}
/** The steps as the file keeps them, so a list or an export can name them without running anything. */
export function stepsFor(state: PlayerState): NonNullable<AnimationFile["settings"]["steps"]> {
  let at = 0;
  return state.steps.map(({ name, seconds, notes }) => {
    const step = { name, at: Math.round(at * 1000) / 1000, seconds: Math.round(seconds * 1000) / 1000, ...(notes && { notes }) };
    at += seconds;
    return step;
  });
}

/** One picture for each step, as it stands when the step has ended: for paper, for slides without animations, and for PowerPoint. */
export async function stepsOf(file: AnimationFile, options: PictureOptions = {}): Promise<(Picture & { name: string; notes: string })[]> {
  return withPlayer(file, options, async (player, state) => {
    const out: (Picture & { name: string; notes: string })[] = [];
    for (const [i, { name, notes }] of state.steps.entries()) out.push({ ...(await pictureAt(player, file, options.theme, stepEnd(state, i))), name, notes });
    return out;
  });
}

/** Any picture of an animation as a PNG, `width` pixels wide. */
export async function pngOf(svg: string, file: Pick<AnimationFile, "width" | "height">, width = file.width * 2): Promise<Blob> {
  const canvas = canvasOf(width, (width * file.height) / file.width);
  await paint(canvas, svg, file, null);
  return toBlob(canvas);
}

// --- Films ---------------------------------------------------------------------------------------------------------------------------------------
export type FilmKind = "mp4" | "webm" | "gif";
export interface FilmOptions extends PictureOptions {
  kind: FilmKind;
  /** How wide it is; as the animation is, times two for a film, when it is left out. */
  width?: number;
  /** Pictures a second: 30 for a film and 20 for a GIF when it is left out. */
  rate?: number;
  /** How long it rests at the end of a step, in seconds. */
  rest?: number;
  /** From 0 to 1. */
  onProgress?: (part: number) => void;
}
export interface FilmResult {
  blob: Blob;
  width: number;
  height: number;
  seconds: number;
}

/** The moments of a film, one for each picture: every step to its end, a rest there, and on. */
export function momentsOf(state: Pick<PlayerState, "steps" | "endless">, rate: number, rest: number): Moment[] {
  const out: Moment[] = [];
  let carried = 0;
  state.steps.forEach(({ seconds, auto }, step) => {
    const last = step === state.steps.length - 1;
    // What goes on by itself ends where it would begin again; a story rests a little longer on its last picture.
    const pause = auto || (state.endless && last && seconds > 0) ? 0 : last ? Math.max(rest, 1.5) : rest;
    const count = Math.max(1, Math.round((seconds + pause) * rate));
    for (let i = 0; i < count; i++) {
      const time = i / rate;
      // While it rests the clock runs on for what swings, but a story stands still.
      out.push({ step, time: state.endless ? time : Math.min(time, seconds), carried });
    }
    if (state.endless) carried += count / rate - seconds;
  });
  return out;
}

const H264 = ["avc1.640028", "avc1.4d0028", "avc1.42e028", "avc1.640032", "avc1.42e01f"];
interface Packer {
  config: VideoEncoderConfig;
  webm?: "V_VP9" | "V_VP8";
}
async function packerFor(kind: "mp4" | "webm", width: number, height: number, rate: number): Promise<Packer | null> {
  if (typeof VideoEncoder === "undefined") return null;
  const usual = { width, height, framerate: rate, bitrate: Math.round(Math.max(1.5e6, width * height * rate * 0.09)), latencyMode: "quality" as const };
  const tries: Packer[] =
    kind === "mp4"
      ? H264.map((codec) => ({ config: { ...usual, codec, avc: { format: "avc" as const } } }))
      : [
          { config: { ...usual, codec: "vp09.00.40.08" }, webm: "V_VP9" },
          { config: { ...usual, codec: "vp8" }, webm: "V_VP8" },
        ];
  for (const packer of tries) {
    try {
      if ((await VideoEncoder.isConfigSupported(packer.config)).supported) return packer;
    } catch {
      // This browser does not know it: the next.
    }
  }
  return null;
}
/** The kinds of film this computer can make. A GIF always works. */
export async function filmKinds(): Promise<FilmKind[]> {
  const [a, b] = await Promise.all([packerFor("mp4", 1920, 1080, 30), packerFor("webm", 1920, 1080, 30)]);
  return [...(a ? (["mp4"] as const) : []), ...(b ? (["webm"] as const) : []), "gif"];
}

const even = (n: number): number => Math.max(2, Math.round(n / 2) * 2);

/** A film of the whole animation, moment by moment. `signal` stops it at the next picture. */
export async function filmOf(file: AnimationFile, options: FilmOptions): Promise<FilmResult> {
  const { kind, signal, onProgress, theme = LIGHT } = options;
  const rate = options.rate ?? (kind === "gif" ? 20 : 30);
  const width = even(options.width ?? (kind === "gif" ? Math.min(960, file.width) : file.width * 2));
  const height = even((width * file.height) / file.width);
  const packer = kind === "gif" ? null : await packerFor(kind, width, height, rate);
  if (kind !== "gif" && !packer) throw new Error(kind === "mp4" ? "This computer cannot make an MP4 film. A GIF always works." : "This computer cannot make a WebM film. A GIF always works.");
  return withPlayer(file, options, async (player, state) => {
    const moments = momentsOf(state, rate, options.rest ?? 0.8);
    if (moments.length > 60 * 60 * rate) throw new Error("This animation is too long for a film.");
    const canvas = canvasOf(width, height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const seconds = moments.length / rate;
    let shown = "";
    /** Puts a moment on the canvas; false when it looks as the one before. */
    const show = async (at: Moment): Promise<boolean> => {
      signal?.throwIfAborted();
      const { svg } = await player.ask(["still"], at);
      if (svg === undefined) throw new Error("A picture of this animation is too large for a film.");
      if (svg === shown) return false;
      shown = svg;
      await paint(canvas, svg, file, theme.background);
      return true;
    };

    if (!packer) {
      // First a look at some of the pictures, to choose the colours for all of them.
      const colours = new ColourCount();
      const looks = Math.min(16, moments.length);
      for (let i = 0; i < looks; i++) {
        if (await show(moments[Math.round((i * (moments.length - 1)) / Math.max(1, looks - 1))]!)) colours.add(ctx.getImageData(0, 0, width, height).data);
      }
      const writer = new GifWriter(width, height, colours.palette());
      let data = ctx.getImageData(0, 0, width, height).data;
      for (const [i, at] of moments.entries()) {
        if (await show(at)) data = ctx.getImageData(0, 0, width, height).data;
        writer.add(data, 1000 / rate);
        onProgress?.((i + 1) / moments.length);
      }
      return { blob: writer.finish(), width, height, seconds };
    }

    const pictures: Packed[] = [];
    let setup: Uint8Array | null = null;
    let broken: Error | null = null;
    const encoder = new VideoEncoder({
      output(chunk, more) {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        pictures.push({ data, at: chunk.timestamp, key: chunk.type === "key" });
        const given = more?.decoderConfig?.description;
        if (given && !setup) setup = ArrayBuffer.isView(given) ? new Uint8Array(given.buffer, given.byteOffset, given.byteLength).slice() : new Uint8Array(given.slice(0));
      },
      error: (e) => (broken = e),
    });
    try {
      encoder.configure(packer.config);
      for (const [i, at] of moments.entries()) {
        // A picture that is the same as the last is still packed: some players show nothing for a long still stretch otherwise.
        await show(at);
        if (broken) throw broken;
        const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / rate), duration: Math.round(1e6 / rate) });
        encoder.encode(frame, { keyFrame: i % (rate * 4) === 0 });
        frame.close();
        while (encoder.encodeQueueSize > 8) await new Promise((done) => setTimeout(done, 4));
        onProgress?.((i + 1) / (moments.length + 1));
      }
      await encoder.flush();
      if (broken) throw broken;
    } finally {
      if (encoder.state !== "closed") encoder.close();
    }
    const film: Film = { width, height, length: seconds * 1e6, pictures };
    if (kind === "mp4" && !setup) throw new Error("This computer made a film that cannot be put in an MP4. Choose WebM or GIF.");
    onProgress?.(1);
    return { blob: packer.webm ? webm(film, packer.webm) : mp4(film, setup!), width, height, seconds };
  });
}

/** The program's own fault, when that is why something failed. */
export const faultOf = (error: unknown): Fault | null => (error && typeof error === "object" && "fault" in error ? ((error as { fault: Fault | null }).fault ?? null) : null);
