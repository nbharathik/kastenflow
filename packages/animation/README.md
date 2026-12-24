# @kasten-slides/animation

Custom animations: a picture file with a program in it, a sealed box that runs the program, a small library to write one with, checks
in plain words, and stills, step pictures and films from any of them. React is only needed for the `AnimationView` component.

- `runner/`: what runs inside the sealed frame. Plain scripts, loaded in order. `story.js`, `shapes.js` and the rest are the library
  a program uses; `runner.js` talks with the window outside.
- `src/file/`: reads and writes `*.animation.svg` (also by itself as `@kasten-slides/animation/file`).
- `src/`: the box, the player, the checks, pictures and films, and the React component.
- `gallery/`: ready examples, real files.

How a program is written is in `docs/animations.md`.
