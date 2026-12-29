/** The connection's line: the board's curve, straight, or elbowed as in a
 * flowchart. */
export const LINES = [
  { line: "curve", name: "Curved line", d: "M4 18C10 18 14 6 20 6" },
  { line: "straight", name: "Straight line", d: "M4 18L20 6" },
  { line: "elbow", name: "Elbow line", d: "M4 18H12V6H20" },
] as const;
