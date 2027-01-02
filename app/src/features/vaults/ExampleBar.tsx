import "./vaults.css";

import { exampleOpen, leaveExample } from "../../lib/example";
import { Button } from "../../ui/Button";

/** The thin line above the example, for as long as it is open: that nothing is kept, and the way out of it. */
export function ExampleBar() {
  if (!exampleOpen()) return null;
  return (
    <div role="region" aria-label="Example" className="kasten-example-bar" data-tauri-drag-region="deep">
      <span>Example, nothing is kept.</span>
      <Button size="sm" onClick={leaveExample}>
        Make my own
      </Button>
    </div>
  );
}
