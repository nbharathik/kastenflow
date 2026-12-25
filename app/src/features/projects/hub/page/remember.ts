// What the page of projects has to have noticed before it is opened: the tabs
// left in each project, where the person wrote, and when a project was in
// front. Begun once the window is at rest.

import { hearWriting } from "./last-places";
import { rememberTabs } from "./left-tabs";
import { watchLooks } from "./looked";

let started = false;
/** Remembers from now on; asked for again it changes nothing. */
export function startRemembering(): Promise<void> {
  if (!started) {
    rememberTabs();
    hearWriting();
    watchLooks();
  }
  started = true;
  return Promise.resolve();
}
