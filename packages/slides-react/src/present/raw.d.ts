// Files imported as their text (`?raw`): reveal.js's stylesheet and source, which the exported web page carries.
declare module "*?raw" {
  const text: string;
  export default text;
}

/** A file's address, as the bundler gives it (the letters of the animation package's formulas). */
declare module "*?url" {
  const url: string;
  export default url;
}
