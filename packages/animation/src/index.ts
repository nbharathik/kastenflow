// Custom animations: a picture file with a program in it, run in a sealed frame.

export { AnimationView, type AnimationViewProps, stillUrl } from "./AnimationView";
export { type CheckResult, checkAnimation, type Remark, sayCheck } from "./check";
export * from "./file";
export { withLetters } from "./fonts";
export { type FrameSource, setFrameSource } from "./frame-source";
export {
  bestMoment,
  type FilmKind,
  filmKinds,
  filmOf,
  type FilmOptions,
  type FilmResult,
  type Picture,
  type PictureOptions,
  pngOf,
  stepsOf,
  stillOf,
} from "./pictures";
export { type AnimationEvent, type Answer, createPlayer, type Fault, type Moment, type Player, type PlayerOptions, type PlayerState, type PointerMove, type Step } from "./player";
export { cleanEvent } from "./said";
export { createStage, MOST_LIVE, type Stage, type StageOptions, type StageState } from "./stage";
export { standalonePage, type StandaloneOptions } from "./standalone";
export { follow, lead, type Told } from "./together";
export { type AnimationTheme, DARK, LIGHT, recolour, themeFromDeck, themeFromPage, withoutPaper } from "./theme";
export { forgive, wasRunning } from "./watch";
