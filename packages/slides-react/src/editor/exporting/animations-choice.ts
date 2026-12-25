// What the animations of a deck become in PowerPoint: asked the first time, and then remembered in this browser.

import type { AnimationsAs } from "../../export/animation-pictures.ts";
import { readChoice, writeChoice } from "../ui-prefs.ts";

const KEY = "ks-pptx-animations";
const CHOICES: readonly (AnimationsAs | "")[] = ["still", "steps", "film"];

/** What was chosen before; null when nobody was asked yet. */
export const keptAnimations = (): AnimationsAs | null => readChoice<AnimationsAs | "">(KEY, CHOICES, "") || null;

export const keepAnimations = (choice: AnimationsAs): void => writeChoice(KEY, choice);
