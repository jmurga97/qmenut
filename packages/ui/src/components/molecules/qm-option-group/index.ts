import { html } from "lit";
import { property } from "lit/decorators.js";

import componentStylesText from "./styles.css?inline";
import { qmHostResetStyles } from "../../../internal/base-styles";
import { createComponentStyles } from "../../../internal/component-styles";
import { QmElement } from "../../../internal/qm-element";

export const QM_OPTION_GROUP_TAG_NAME = "qm-option-group";
const componentStyles = createComponentStyles(componentStylesText);
export class QmOptionGroup extends QmElement {
  static styles = [qmHostResetStyles, componentStyles];
  @property() label = "";
  @property() hint = "";
  @property({ type: Boolean }) single = false;
  @property({ type: Number }) maximum = Infinity;
  @property({ attribute: false }) options: { id: string; name: string; price: string; selected: boolean }[] = [];
  private choose(id: string) {
    this.postEvent({ name: "qm-change", detail: { id } });
  }
  render() {
    return html`<fieldset>
      <legend>${this.label}</legend>
      <small>${this.hint}</small
      >${this.options.map((o) => html`<label><input name="choice" type=${this.single ? "radio" : "checkbox"} .checked=${o.selected} ?disabled=${!this.single && !o.selected && this.options.filter((v) => v.selected).length >= this.maximum} @change=${() => this.choose(o.id)} /><span>${o.name}</span><b>${o.price}</b></label>`)}
    </fieldset>`;
  }
}
export function defineQmOptionGroup() {
  if (!customElements.get(QM_OPTION_GROUP_TAG_NAME)) customElements.define(QM_OPTION_GROUP_TAG_NAME, QmOptionGroup);
}
declare global {
  interface HTMLElementTagNameMap {
    "qm-option-group": QmOptionGroup;
  }
}
