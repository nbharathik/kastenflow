// Animations as the window sees them: a picture in assets/ (`<name>.animation.svg`) with a program in it. The package
// @kasten-slides/animation reads what is in the file and shows it; every change goes through these calls.

import type { AnimationEdit, AnimationInput, AnimationSettings, StepInfo } from "@kasten-slides/animation/file";

/** An animation in a list. */
export interface AnimationInfo {
  path: string;
  title: string;
  description: string | null;
  width: number;
  height: number;
  steps: StepInfo[];
  inputs: Pick<AnimationInput, "name" | "kind" | "asset">[];
  /** Whether its still shows what the program draws now. */
  drawn: boolean;
}

/** An animation opened: the whole file, and the hash a change brings back. */
export interface AnimationDoc {
  path: string;
  hash: string;
  text: string;
  /** What the program is known by (`animationKnown`). */
  codeHash: string;
}

export interface NewAnimation {
  settings: AnimationSettings;
  code: string;
  still?: string | null;
}

export interface AnimationOps {
  animations(): Promise<AnimationInfo[]>;
  animation(path: string): Promise<AnimationDoc>;
  /** Keeps a new one as `assets/<title>.animation.svg`, numbered when the name is taken. One Undo takes it back. */
  createAnimation(animation: NewAnimation): Promise<AnimationDoc>;
  /** Changes the code, the settings or the still, and nothing else in the file. Refused when it changed since `baseHash`. */
  editAnimation(path: string, change: AnimationEdit, baseHash?: string | null): Promise<AnimationDoc>;
  /** Moves it to the trash; resolves to where it went. */
  trashAnimation(path: string): Promise<string>;
  /** Puts a trashed one back; resolves to its path. */
  restoreAnimation(trashed: string): Promise<string>;
  /** Whether a program may start by itself: it was written in this app, or somebody pressed Play on it before. */
  animationKnown(codeHash: string): Promise<boolean>;
  /** Somebody pressed Play on a program. */
  allowAnimation(codeHash: string): Promise<void>;
  /** What an agent of this computer wrote while the app was closed, and which is not drawn yet. Each is told until it is drawn. */
  animationsToDraw(): Promise<string[]>;
}
