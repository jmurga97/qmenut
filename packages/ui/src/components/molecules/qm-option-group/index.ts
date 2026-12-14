import { html, nothing } from "lit";
import { property } from "lit/decorators.js";

import componentStylesText from "./styles.css?inline";
import { qmHostResetStyles } from "../../../internal/base-styles";
import { createComponentStyles } from "../../../internal/component-styles";
import { QmElement } from "../../../internal/qm-element";

export const QM_OPTION_GROUP_TAG_NAME = "qm-option-group";
const componentStyles = createComponentStyles(componentStylesText);
const check = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>`;

/**
 * One choice group of the dish sheet: name, rule ("Elige 1"), a required badge that turns into a check
 * once satisfied, and radio (`single`) or checkbox rows with their price delta.
 */
export class QmOptionGroup extends QmElement {
  static styles = [qmHostResetStyles, componentStyles];
  @property() label = "";
  /** How many to pick, in words. */
  @property() rule = "";
  /** Badge text for a required group; empty for optional ones. */
  @property({ attribute: "required-label" }) requiredLabel = "";
  @property({ type: Boolean }) done = false;
  @property({ type: Boolean, reflect: true }) invalid = false;
  @property({ type: Boolean }) single = false;
  @property({ type: Number }) maximum = Infinity;
  @property({ attribute: false }) options: { id: string; name: string; price: string; selected: boolean }[] = [];
  private choose(id: string) {
    this.postEvent({ name: "qm-change", detail: { id } });
  }
  private badge() {
    if (!this.requiredLabel) return nothing;
    return this.done ? html`<i class="done">${check}</i>` : html`<i>${this.requiredLabel}</i>`;
  }
  render() {
    const full = this.options.filter((v) => v.selected).length >= this.maximum;
    return html`<fieldset aria-invalid=${this.invalid ? "true" : "false"}>
      <legend><span>${this.label}</span>${this.badge()}</legend>
      <small>${this.rule}</small>
      ${this.options.map(
        (o) =>
          html`<label
            ><input
              name="choice"
              type=${this.single ? "radio" : "checkbox"}
              .checked=${o.selected}
              ?disabled=${!this.single && !o.selected && full}
              @change=${() => this.choose(o.id)}
              @click=${() => this.single && o.selected && !this.requiredLabel && this.choose(o.id)}
            /><span>${o.name}</span>${o.price ? html`<b>${o.price}</b>` : nothing}</label
          >`,
      )}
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
