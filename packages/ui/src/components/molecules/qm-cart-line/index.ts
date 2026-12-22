import { html } from "lit";
import { property } from "lit/decorators.js";

import componentStylesText from "./styles.css?inline";
import { qmHostResetStyles } from "../../../internal/base-styles";
import { createComponentStyles } from "../../../internal/component-styles";
import { QmElement } from "../../../internal/qm-element";

export const QM_CART_LINE_TAG_NAME = "qm-cart-line";
const componentStyles = createComponentStyles(componentStylesText);
export class QmCartLine extends QmElement {
  static styles = [qmHostResetStyles, componentStyles];
  @property() name = "";
  @property() amount = "";
  @property() choices = "";
  render() {
    return html`<header><strong>${this.name}</strong><b>${this.amount}</b></header>
      <small>${this.choices}</small><slot></slot>`;
  }
}
export function defineQmCartLine() {
  if (!customElements.get(QM_CART_LINE_TAG_NAME)) customElements.define(QM_CART_LINE_TAG_NAME, QmCartLine);
}
declare global {
  interface HTMLElementTagNameMap {
    "qm-cart-line": QmCartLine;
  }
}
