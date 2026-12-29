// The presenter's window shows a slide's widgets as they are on the page. They are used on the slide of the show itself.

import { drawBlocks } from "@kasten-slides/react/blocks";
import { createElement, lazy } from "react";

drawBlocks(
  "widget",
  lazy(async () => {
    const { default: SlideWidget } = await import("./SlideWidget");
    return { default: (props) => createElement(SlideWidget, { ...props, live: false }) };
  }),
);
