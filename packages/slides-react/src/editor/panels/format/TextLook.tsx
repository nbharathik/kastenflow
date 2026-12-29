import type { JSX } from "react";

import { textFormat } from "../../commands/index.ts";
import { ColorButton } from "../../toolbar/ColorButton.tsx";
import { FontFamily } from "../../toolbar/FontFamily.tsx";
import { FontSize } from "../../toolbar/FontSize.tsx";
import { StyleMenu } from "../../toolbar/StyleMenu.tsx";
import { CommandButton } from "../../toolbar/ToolButton.tsx";
import type { TextView } from "../../toolbar/useTextView.ts";
import type { EditorUi } from "../../ui-state.ts";
import { Row } from "./controls.tsx";

/** How the words look: their style, font and size, the marks, the two colours and a link. The controls are the ones the bars have. `size` off leaves the size to its own field. */
export function TextLook({ view, ui, size = true }: { view: TextView; ui: EditorUi; size?: boolean }): JSX.Element {
  const { ctx, format, base } = view;
  const { theme } = ctx.session.deck;
  const color = format.color === null ? base.color : format.color;
  const on = (value: boolean | "mixed") => value === true;
  return (
    <div className="ks-sp-type" role="group" aria-label="Look of the words">
      <Row label="Style">
        <StyleMenu view={view} ui={ui} />
      </Row>
      <Row label="Font">
        <FontFamily view={view} ui={ui} />
      </Row>
      {size ? (
        <Row label="Size">
          <FontSize view={view} ui={ui} />
        </Row>
      ) : null}
      <div className="ks-sp-buttons">
        <CommandButton id="text.bold" ctx={ctx} on={on(format.bold)} />
        <CommandButton id="text.italic" ctx={ctx} on={on(format.italic)} />
        <CommandButton id="text.underline" ctx={ctx} on={on(format.underline)} />
        <CommandButton id="text.strike" ctx={ctx} on={on(format.strike)} />
        <ColorButton
          theme={theme}
          icon="baseline"
          label="Text colour"
          value={color === "mixed" ? null : color}
          mixed={color === "mixed"}
          noneLabel="Automatic"
          onPick={(picked) => textFormat.setColor(ctx, picked)}
        />
        <ColorButton
          theme={theme}
          icon="highlighter"
          label="Highlight colour"
          value={format.highlight === "mixed" ? null : format.highlight}
          mixed={format.highlight === "mixed"}
          noneLabel="None"
          onPick={(picked) => textFormat.setHighlight(ctx, picked)}
        />
        <CommandButton id="text.link" ctx={ctx} label="Insert link" on={typeof format.link === "string"} />
        <CommandButton id="text.clear" ctx={ctx} />
      </div>
    </div>
  );
}
