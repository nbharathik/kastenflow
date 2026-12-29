On a slide give `deck`, `slide` and, in `on_slide`, only what you need of this. KastenFlow must be open: a program that does not run is not placed.

- `id`: the animation to change (give only what changes, `code` whole), or a picture to turn into one.
- Where: `box` {x, y, w, h}, `placeholder` (a picture slot, by role) or `auto` (true: the largest free space, as when nothing is said).
- `replaces`: ids of elements it shows in motion. It goes over them; they stay until the person decides.
- `width`, `height`: of the picture drawn on, 100 to 4096; 960 by 540 when left out. Match the proportions of the place.
- `start`: `auto` (with the slide), `click` or `never` (only by hand). `at`: the slide's step it begins at.
- `steps`: its own steps to go through, from 0, one a click; all when left out, [] plays through. `loop`: true or false.
- `values`: values of its inputs for this slide only, as text.

Use one where something changes, a process has steps, or the audience plays with a quantity; one or two in a talk. A photo, one fact or a list is better as a plain picture or words.
