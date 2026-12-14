import { html } from "lit";
import { property } from "lit/decorators.js";

import componentStylesText from "./styles.css?inline";
import { qmHostResetStyles } from "../../../internal/base-styles";
import { createComponentStyles } from "../../../internal/component-styles";
import { QmElement } from "../../../internal/qm-element";

export const QM_CART_BAR_TAG_NAME = "qm-cart-bar";
const componentStyles = createComponentStyles(componentStylesText);
export class QmCartBar extends QmElement {
  static styles = [qmHostResetStyles, componentStyles];
  @property() label = "";
  @property() amount = "";
  /** Item count, or the order number on the "your order" bar. */
  @property() count: number | string = 0;
  render() {
    return html`<span class="count"><slot name="icon"></slot>${this.count}</span><strong>${this.label}</strong
      ><b>${this.amount}</b>`;
  }
}
export function defineQmCartBar() {
  if (!customElements.get(QM_CART_BAR_TAG_NAME)) customElements.define(QM_CART_BAR_TAG_NAME, QmCartBar);
}
declare global {
  interface HTMLElementTagNameMap {
    "qm-cart-bar": QmCartBar;
  }
}
