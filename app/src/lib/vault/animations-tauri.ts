// Animations through Tauri commands, each a one-to-one wrapper over a kasten-core op (app/src-tauri/src/commands/animations.rs).

import { invoke } from "@tauri-apps/api/core";

import type { AnimationDoc, AnimationInfo, AnimationOps } from "./animation-types";

export const tauriAnimations: AnimationOps = {
  animations: () => invoke<AnimationInfo[]>("list_animations"),
  animation: (path) => invoke<AnimationDoc>("read_animation", { path }),
  createAnimation: (animation) => invoke<AnimationDoc>("create_animation", { animation }),
  editAnimation: (path, change, baseHash) => invoke<AnimationDoc>("edit_animation", { path, change, baseHash: baseHash ?? null }),
  trashAnimation: (path) => invoke<string>("trash_animation", { path }),
  restoreAnimation: (trashed) => invoke<string>("restore_animation", { trashed }),
  animationKnown: (hash) => invoke<boolean>("animation_known", { hash }),
  animationsToDraw: () => invoke<string[]>("animations_to_draw"),
  allowAnimation: (hash) => invoke<void>("animation_allow", { hash }),
};
