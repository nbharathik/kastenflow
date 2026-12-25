// "Write a talk": a page with a small example in it, one slide for each thing a talk can do, to write over.

import { noteAt } from "../workspace/tree";
import { useWorkspace } from "../workspace/store";
import { usePrefs } from "../workspace/prefs";
import { focusPageSoon } from "../../shell/sidebar/focus-page";
import { localStamp } from "../templates/template-vars";

export const EXAMPLE_TITLE = "The title of your talk";

/** It teaches by being what it says: each part is written the way it explains. */
export const EXAMPLE = `Your name, and where you speak

## A heading starts a slide

- Short lines go on it
- A few words each
- Three or four are enough

A longer sentence like this one is what you say: it is not on the slide, it waits in your notes.

## Numbered lines become steps

1. Write the headings
2. Add a few short lines
3. Choose a theme
4. Present

## Two things side by side

On the slide: a few words to remember

In your notes: everything you want to say about them

## One number says a lot

1 idea for each slide

Say here where the number comes from, and what it means for the people who listen to you.
`;

/** Makes the page in the project in front, opens it with its slides, and puts the caret in its title. */
export async function newTalk(): Promise<void> {
  const { client, place, notes, create, noteChanged, openPath, toast } = useWorkspace.getState();
  if (!client) return;
  const project = place.path ? (noteAt(notes, place.path)?.project ?? null) : null;
  // A failure is said by the store itself.
  const made = await create({ kind: "page", title: EXAMPLE_TITLE, project, body: EXAMPLE, date: localStamp() }, false);
  if (!made) return;
  usePrefs.getState().set({ talkSlides: true });
  let { path } = made.meta;
  try {
    const talk = await client.setMeta(path, "layout", "talk", made.hash);
    noteChanged(talk.meta);
    path = talk.meta.path;
  } catch (err) {
    // The page is there with its words; its menu can still make it a talk.
    toast(`The slides could not be put beside the page: ${err instanceof Error ? err.message : String(err)}`, "failed");
  }
  openPath(path);
  focusPageSoon(EXAMPLE_TITLE, "title");
}
