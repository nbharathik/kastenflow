import { memo } from "react";

import type { PartProps } from "../host";
import { PartList } from "../PartView";
import { Title } from "./Title";

/** Parts under one another. */
export const BoxPart = memo(function BoxPart({ part }: PartProps) {
  return (
    <div className="kasten-w-stack">
      <Title text={part.title} />
      <PartList parts={part.parts} />
    </div>
  );
});
