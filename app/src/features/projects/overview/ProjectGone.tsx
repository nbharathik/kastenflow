// What a view of a project shows once the project is not there any more.

import "./overview.css";

import { Button } from "../../../ui/Button";
import { useWorkspace } from "../../workspace/store";

export function ProjectGone() {
  return (
    <div className="kasten-overview">
      <p className="kasten-overview-empty">This project could not be found. It may have been moved or put in the trash.</p>
      <div className="mt-3 flex justify-center">
        <Button onClick={() => useWorkspace.getState().go({ view: "home" })}>Go home</Button>
      </div>
    </div>
  );
}
