// A whiteboard's own keys and gestures, for the sheet of all keys.

import type { KeyTable } from "./sheet";

export const BOARD_KEYS: readonly KeyTable[] = [
  {
    title: "Choose",
    rows: [
      ["Tab, Shift+Tab", "The next and the previous thing, as the board is read"],
      ["← ↑ → ↓", "The nearest thing that way"],
      ["Shift+← ↑ → ↓", "Choose more"],
      ["Enter", "Write in a card, sticky, shape or section"],
      ["Space", "Open a card's page beside the board, and close it"],
      ["Alt+← ↑ → ↓", "Move what is chosen; Shift for more. With nothing chosen, Alt+← goes back"],
      ["Ctrl+Alt+← ↑ → ↓", "Make it narrower, shorter, wider, taller; with nothing chosen they are the app's keys"],
      ["Alt+F10", "Go to the bar over what is chosen; Esc comes back"],
      [". or Shift+F10", "Everything that can be done with what is chosen"],
      ["K", "Connect: the arrows choose the other end, Enter connects"],
      ["J", "Go along its connections; Enter writes on one, Delete takes it away"],
      ["Esc", "Let go, one step at a time; once more, and Tab goes on to the tools"],
    ],
  },
  {
    title: "Move around",
    rows: [
      ["Scroll", "Pan"],
      ["Ctrl+scroll or pinch", "Zoom"],
      ["Right-drag, middle-drag or Space+drag", "Pan"],
      ["Ctrl+← ↑ → ↓", "Move the view; Shift for more"],
      ["F or Shift+1", "Fit everything in view"],
      ["+ and −, Shift+0", "Zoom in and out, back to 100%"],
      ["M", "Minimap"],
      ["\\", "Focus mode: hide the bars; they come back at an edge or on a key"],
      ["P", "Present: each section a slide, from the selected one"],
      ["→ or Space, ←", "Next and previous slide; Esc ends"],
    ],
  },
  {
    title: "Tools",
    rows: [
      ["V", "Select and move"],
      ["H", "Hand: drag to pan"],
      ["D", "Pen; pick a width and colour beside the bar"],
      ["X", "Erase drawings: drag across them"],
      ["R, O", "Rectangle, ellipse: click or drag out, or Enter for the middle of the view"],
      ["L", "Connector: drag from one thing to another, or click both"],
      ["Esc", "Back to selecting"],
    ],
  },
  {
    title: "Make",
    rows: [
      ["Double-click", "A new card or sticky, as chosen under More"],
      ["C", "New card"],
      ["S", "New sticky"],
      ["G", "Wrap the selection in a section"],
      ["Ctrl+Enter", "The next sticky, also while writing; in a mind map, a sibling"],
      ["Ctrl+Shift+Enter, or Tab while writing", "A sticky joined to this one, to grow a mind map"],
      ["Right-click", "Everything else"],
    ],
  },
  {
    title: "Change",
    rows: [
      ["1 to 9, 0", "Colour the selection; none"],
      ["Double-click a thing", "Write in it"],
      ["Alt while dragging", "Move without lining up"],
      ["E", "Show the whole card"],
      ["N", "Turn stickies into notes, or notes into stickies, where they are"],
      ["T", "Turn stickies into to-dos"],
      ["] and [", "Bring the selection to the front, send it to the back"],
      ["Delete", "Take off the board (the note stays)"],
      ["Ctrl+Z, Ctrl+Shift+Z", "Undo, redo"],
      ["Ctrl+A, Shift+drag", "Select all, add to the selection"],
      ["Ctrl+C, Ctrl+X, Ctrl+V", "Copy, cut and paste, onto any board; a picture, a web address or words from anywhere"],
      ["Ctrl+D", "Duplicate the selection"],
      ["Ctrl+F", "Find a card, sticky or section on the board"],
    ],
  },
];
