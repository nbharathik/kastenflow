/** The room the stage keeps round the slide, both sides together (`.ks-page-wrap`). */
const PADDING = 48;

/** The zoom at which a slide fits a stage. */
export const slideFit = (room: { w: number; h: number }, slide: { w: number; h: number }): number => Math.max(0.05, Math.min((room.w - PADDING) / slide.w, (room.h - PADDING) / slide.h));
