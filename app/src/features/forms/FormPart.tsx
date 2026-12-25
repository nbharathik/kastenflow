// A form as a part of a widget; its code loads with the first one shown.

import { memo } from "react";

import { lazyNow } from "../../lib/lazy-now";
import { useWidget, type PartProps } from "../widgets/view/host";

const FormBlock = lazyNow(() => import("./FormBlock").then((m) => m.FormBlock));

export const FormPart = memo(function FormPart({ part }: PartProps) {
  const { host } = useWidget();
  return <FormBlock part={part} host={host} waiting={<div className="kasten-widget-coming" aria-hidden="true" />} />;
});
