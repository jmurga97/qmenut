import { html } from "lit";
import { property } from "lit/decorators.js";

import componentStylesText from "./styles.css?inline";
import { qmHostResetStyles } from "../../../internal/base-styles";
import { createComponentStyles } from "../../../internal/component-styles";
import { QmElement } from "../../../internal/qm-element";

export const QM_QUANTITY_TAG_NAME = "qm-quantity";
const componentStyles = createComponentStyles(componentStylesText);
// Lucide minus/plus strokes, so the stepper matches the web's icons.
const minus = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>`;
const plus = html`<svg viewBox="0 0 24 24" aria-hidden="true">
  <path d="M5 12h14" />
  <path d="M12 5v14" />
</svg>`;
export class QmQuantity extends QmElement {
  static styles = [qmHostResetStyles, componentStyles];
  @property({ type: Number }) quantity = 1;
  @property() decreaseLabel = "";
  @property() increaseLabel = "";
  private step(by: number) {
    this.postEvent({ name: "qm-change", detail: { quantity: this.quantity + by } });
  }
  render() {
    return html`<button
        type="button"
        aria-label=${this.decreaseLabel}
        ?disabled=${this.quantity <= 1}
        @click=${() => this.step(-1)}
      >
        ${minus}</button
      ><output>${this.quantity}</output
      ><button
        type="button"
        aria-label=${this.increaseLabel}
        ?disabled=${this.quantity >= 20}
        @click=${() => this.step(1)}
      >
        ${plus}
      </button>`;
  }
}
export function defineQmQuantity() {
  if (!customElements.get(QM_QUANTITY_TAG_NAME)) customElements.define(QM_QUANTITY_TAG_NAME, QmQuantity);
}
declare global {
  interface HTMLElementTagNameMap {
    "qm-quantity": QmQuantity;
  }
}
