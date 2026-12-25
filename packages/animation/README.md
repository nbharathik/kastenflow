# @kasten-slides/animation

Custom animations: a picture file with a program in it, a sealed box that runs the program, a small library to write one with, checks
in plain words, and stills, step pictures and films from any of them. React is only needed for the `AnimationView` component.

- `runner/`: what runs inside the sealed frame. Plain scripts, loaded in order. `story.js`, `shapes.js` and the rest are the library
  a program uses; `runner.js` talks with the window outside.
- `src/file/`: reads and writes `*.animation.svg` (also by itself as `@kasten-slides/animation/file`).
- `src/`: the box, the player, the checks, pictures and films, and the React component.
- `gallery/`: ready examples, real files.
- `short-help.md`: the help in a few lines, for the description of an agent's tool.

How a program is written is in `docs/animations.md` and `skills/kasten-animations/SKILL.md`; the file in `docs/vault-format.md`.

## Show one

```tsx
<AnimationView file={text} theme={themeFromPage(element)} trusted={known} onTrust={remember} />
```

It shows the still at once and the living thing in the same place. `inputs` gives the values of inputs that are files of the vault, by
the input's name. `trusted={false}` waits for a click on Play and calls `onTrust`. `still` keeps it a picture. The app has its own
wrapper that opens a file of the vault and does all of this: `app/src/features/animations/VaultAnimation.tsx`, `<VaultAnimation path />`.

**In a deck** use `show` and `bare`: it waits at the end of each step, has no row of its own, and is driven through `ref` (a `Stage`):

| | |
| --- | --- |
| `next()`, `back()` | the next step, the step before; `false` when there is none, so the show goes on to its next slide |
| `goTo(step, time, { end })` | any moment; `end` stands at the end of the step |
| `play()`, `pause()`, `restart()` | |
| `snapshot()` | where it stands and what people changed; given as `start` to a view in another window |

**Two windows in step** (the presenter's and the audience's): the first is given `lead(tell)` as its `onState`, `onEvent` and `onPointer`, `tell`
posts what it gets to the other window, and there `follow(stage, message)` does it. What is dragged, a slider and the pointer go along;
a second window that comes late begins from `snapshot()`.

`onState` tells the phase, the steps (with notes) and the moment. The number of steps is in the file as well (`settings.steps`), so a
deck can count its clicks without running anything. `onKey` gets the keys that were pressed in the picture and not used there. Colours come
from `themeFromDeck(colors, fonts, paper)`. A `Stage` can also be made without React: `createStage({ holder, file, ... })`.

## Pictures, films, pages

```ts
const file = readAnimation(text);
const { still, settings } = await stillOf(file, { theme });       // the inside of an SVG, and what the file notes about it
const text2 = editAnimation(text, { still, settings });           // the file with its new still
const steps = await stepsOf(file, { theme });                     // one picture for each step: { svg, name, notes, step, time }
const png = await pngOf(steps[0].svg, file, 1920);
const kinds = await filmKinds();                                  // what this system can write: ["mp4", "webm", "gif"]
const film = await filmOf(file, { kind: "mp4", theme, rate: 30, signal, onProgress });
const picture = await withLetters(stillOnly(text));                // the file without its program, its letters in it: what leaves the vault
const page = await standalonePage(file, { theme });               // one HTML text for <iframe sandbox="allow-scripts" srcdoc>
```

`standalonePage` needs nothing from anywhere: its letters and formulas are in it. With `words: null` it has no button: the page around it sends the
messages (`play`, `pause`, `go`, `again`) and hears its keys. A page with several keeps `standaloneRunner()` once and a `standaloneJob` for each. `stillUrl(file, theme)` is the still as an address for
`<img>`. A still whose program has changed since is told by `stillIsFresh(file)`.

## Check one

`checkAnimation(file)` runs it once and gives errors, warnings, the steps and a sheet of small pictures (a PNG); `sayCheck(result)` puts
it in words for an agent.

## The frame

`setFrameSource` (from `@kasten-slides/animation/frame-source`, a small module of its own, so a window can call it when it starts) says
where the frame's page comes from. The library and the parser of JavaScript are loaded with the first program that runs. By default it is written into the frame (`srcdoc`). The desktop app's policy lets no
script run that way, so there it is served by the app's closed `smart` scheme (`app/src/features/animations/setup.ts`,
`app/src-tauri/src/smart/animation.rs`). The page is two frames: the outer one holds the policy that lets the inner one load nothing
and go nowhere, and hands messages on. The files of `runner/` are put into both by `src/runner-source.ts` and by the app in the same way.

A script runs there only with the nonce of that one page, which both sides make anew for every frame. The frame gives it to the
program's own script, hides it and then forbids every further script, because a page a program wrote into a frame of its own would have
all the ways out again (Chromium lets a peer connection past the policy). `scripts/animation-walls.mjs` tries that in a browser.

`runner/seal.js` keeps elements that ask for an address (`<link>`, a frame inside, `<object>`) from ever coming into being: a browser looks a
host up for them before it asks the policy. A new way to write HTML into a page has to be closed there. Code pictures use the same
seal and the same two frames.

`guardedProgram` (`src/guard.ts`) writes a look at the clock into every loop and function before the program is sent; `guardCode` does the
same for any other code and tells the line it could not read. Such code is never run.
