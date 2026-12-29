// Tells the slides how a widget is drawn. It is loaded with the first slide that has one.

import { drawBlocks } from "@kasten-slides/react/blocks";
import { lazy } from "react";

drawBlocks("widget", lazy(() => import("./SlideWidget")));
