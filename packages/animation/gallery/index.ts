// The ready examples, as real files: what the insert window shows and what an AI assistant is given to start from. Each one runs with
// nothing to put right. The pictures in them are drawn again with `node scripts/animation-gallery.mjs`.

import barsTable from "./bars-table.animation.svg?raw";
import beforeAfter from "./before-after.animation.svg?raw";
import binarySearch from "./binary-search.animation.svg?raw";
import codeWalk from "./code-walk.animation.svg?raw";
import fourier from "./fourier.animation.svg?raw";
import functionSlider from "./function-slider.animation.svg?raw";
import gradientDescent from "./gradient-descent.animation.svg?raw";
import matrixVector from "./matrix-vector.animation.svg?raw";
import network from "./network.animation.svg?raw";
import neuralNet from "./neural-net.animation.svg?raw";
import normalDistribution from "./normal-distribution.animation.svg?raw";
import pendulum from "./pendulum.animation.svg?raw";
import peopleMap from "./people-map.animation.svg?raw";
import pythagoras from "./pythagoras.animation.svg?raw";
import queueStack from "./queue-stack.animation.svg?raw";
import sorting from "./sorting.animation.svg?raw";
import supplyDemand from "./supply-demand.animation.svg?raw";
import timeline from "./timeline.animation.svg?raw";
import unitCircle from "./unit-circle.animation.svg?raw";
import waterCycle from "./water-cycle.animation.svg?raw";

export interface GalleryItem {
  /** The name of its file, without the ending. */
  id: string;
  /** What kind of thing it is, to look by. */
  group: "Mathematics" | "Computing" | "Science" | "Data" | "Explaining";
  /** The whole file. */
  text: string;
}

export const GALLERY: readonly GalleryItem[] = [
  { id: "unit-circle", group: "Mathematics", text: unitCircle },
  { id: "function-slider", group: "Mathematics", text: functionSlider },
  { id: "pythagoras", group: "Mathematics", text: pythagoras },
  { id: "fourier", group: "Mathematics", text: fourier },
  { id: "matrix-vector", group: "Mathematics", text: matrixVector },
  { id: "normal-distribution", group: "Mathematics", text: normalDistribution },
  { id: "pendulum", group: "Science", text: pendulum },
  { id: "water-cycle", group: "Science", text: waterCycle },
  { id: "gradient-descent", group: "Computing", text: gradientDescent },
  { id: "neural-net", group: "Computing", text: neuralNet },
  { id: "sorting", group: "Computing", text: sorting },
  { id: "binary-search", group: "Computing", text: binarySearch },
  { id: "queue-stack", group: "Computing", text: queueStack },
  { id: "code-walk", group: "Computing", text: codeWalk },
  { id: "network", group: "Computing", text: network },
  { id: "bars-table", group: "Data", text: barsTable },
  { id: "people-map", group: "Data", text: peopleMap },
  { id: "supply-demand", group: "Data", text: supplyDemand },
  { id: "timeline", group: "Explaining", text: timeline },
  { id: "before-after", group: "Explaining", text: beforeAfter },
];

/** What an example is called: the title in its file. */
export const titleOf = (item: GalleryItem): string => (/<title>([^<]*)<\/title>/.exec(item.text)?.[1] ?? item.id).replace(/&amp;/g, "&");
