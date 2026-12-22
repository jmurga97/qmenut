import { html } from "lit";
import { property } from "lit/decorators.js";

import componentStylesText from "./styles.css?inline";
import { qmHostResetStyles } from "../../../internal/base-styles";
import { createComponentStyles } from "../../../internal/component-styles";
import { QmElement } from "../../../internal/qm-element";

export const QM_ORDER_STATUS_TAG_NAME = "qm-order-status";
const componentStyles = createComponentStyles(componentStylesText);
export class QmOrderStatus extends QmElement {
  static styles = [qmHostResetStyles, componentStyles];
  @property({ type: Number }) number = 0;
  @property() label = "";
  @property() time = "";
  @property({ attribute: false }) steps: string[] = [];
  render() {
    const current = this.steps.indexOf(this.label);
    // An order waiting for payment has no number yet.
    const number = this.number ? html`<strong>#${this.number}</strong>` : null;
    return html`${number}
      <h2 aria-live="polite">${this.label}</h2>
      <b>${this.time}</b>${
        this.steps.length > 0
          ? html`<ol>
              ${this.steps.map(
                (step, i) =>
                  html`<li aria-current=${i === current ? "step" : "false"} ?data-done=${i < current}>${step}</li>`,
              )}
            </ol>`
          : null
      }<slot></slot>`;
  }
}
export function defineQmOrderStatus() {
  if (!customElements.get(QM_ORDER_STATUS_TAG_NAME)) customElements.define(QM_ORDER_STATUS_TAG_NAME, QmOrderStatus);
}
declare global {
  interface HTMLElementTagNameMap {
    "qm-order-status": QmOrderStatus;
  }
}
