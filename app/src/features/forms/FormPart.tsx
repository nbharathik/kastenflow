// A form as a part of a widget; its code loads with the first one shown.

import { lazy, memo, Suspense } from "react";

import { useWidget, type PartProps } from "../widgets/view/host";

const FormBlock = lazy(() => import("./FormBlock").then((m) => ({ default: m.FormBlock })));

export const FormPart = memo(function FormPart({ part }: PartProps) {
  const { host } = useWidget();
  return (
    <Suspense fallback={<div className="kasten-widget-coming" aria-hidden="true" />}>
      <FormBlock part={part} host={host} />
    </Suspense>
  );
});
