// Custom animations: a picture file with a program in it, run in a sealed frame.

export { AnimationView, type AnimationViewProps, stillUrl } from "./AnimationView";
export { type CheckResult, checkAnimation, type Remark, sayCheck } from "./check";
export * from "./file";
export { guardLoops } from "./guard";
export {
  bestMoment,
  type FilmKind,
  filmKinds,
  filmOf,
  type FilmOptions,
  type FilmResult,
  inputValues,
  type Picture,
  type PictureOptions,
  pngOf,
  stepsOf,
  stillOf,
} from "./pictures";
export { type AnimationEvent, type Answer, cleanEvent, createPlayer, type Fault, type FrameFont, type FrameSource, type Moment, type Player, type PlayerOptions, type PlayerState, type PointerMove, setFrameFonts, setFrameSource, type Step } from "./player";
export { createStage, MOST_LIVE, type Stage, type StageOptions, type StageState } from "./stage";
export { type AnimationTheme, DARK, LIGHT, recolour, themeFromDeck, themeFromPage, withoutPaper } from "./theme";
export { forgive, wasRunning } from "./watch";
