import { html } from "lit";
import { property } from "lit/decorators.js";

import componentStylesText from "./styles.css?inline";
import { qmHostResetStyles } from "../../../internal/base-styles";
import { createComponentStyles } from "../../../internal/component-styles";
import { QmElement } from "../../../internal/qm-element";

export const QM_QUANTITY_TAG_NAME = "qm-quantity";
const componentStyles = createComponentStyles(componentStylesText);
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
        −</button
      ><output>${this.quantity}</output
      ><button
        type="button"
        aria-label=${this.increaseLabel}
        ?disabled=${this.quantity >= 20}
        @click=${() => this.step(1)}
      >
        +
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
