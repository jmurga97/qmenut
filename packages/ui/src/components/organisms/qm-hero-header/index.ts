import { html, LitElement, nothing } from "lit";
import { property } from "lit/decorators.js";

import componentStylesText from "./styles.css?inline";
import { qmHostResetStyles } from "../../../internal/base-styles";
import { createComponentStyles } from "../../../internal/component-styles";
import { defineQmImage } from "../../atoms/qm-image";
import { defineQmLang } from "../../atoms/qm-lang";
import { defineQmWordmark } from "../../atoms/qm-wordmark";

import type { QmLangOption } from "../../atoms/qm-lang";
import type { TemplateResult } from "lit";

export const QM_HERO_HEADER_TAG_NAME = "qm-hero-header";

const componentStyles = createComponentStyles(componentStylesText);

/**
 * Photo-led menu header (`photoMode: hero`/`heroxl`): full-bleed photo, gradient scrim, a
 * top-left label, a language dropdown, and a bottom cluster (logo + name + tagline) in
 * white text. Reuses `qm-image` for both the background photo and the logo badge (its
 * existing hatch-placeholder/real-`<img>` contract already fits), and `qm-wordmark` for the
 * name. The scrim and label positioning are bespoke markup — no existing atom/token owns
 * "positioned text over a photo," the same reasoning `qm-featured` already uses for its tag
 * block. White-on-photo coloring for `qm-lang`/`qm-wordmark` is done by locally overriding
 * `--qm-emph-ink`/`--qm-ink` on their wrapper — a token override, not shadow-DOM reach-in.
 */
export class QmHeroHeader extends LitElement {
  static styles = [qmHostResetStyles, componentStyles];

  @property({ type: String, attribute: "hero-label" })
  heroLabel = "";

  @property({ type: String })
  name = "";

  @property({ type: String })
  tagline = "";

  @property({ type: String, attribute: "lang-value" })
  langValue = "";

  @property({ attribute: false })
  langOptions: QmLangOption[] = [];

  @property({ type: String, attribute: "lang-label" })
  langLabel = "";

  @property({ type: String, attribute: "currency-value" })
  currencyValue = "";

  @property({ attribute: false })
  currencyOptions: QmLangOption[] = [];

  @property({ type: String, attribute: "currency-label" })
  currencyLabel = "";

  @property({ type: String, attribute: "logo-label" })
  logoLabel = "LOGO";

  @property({ type: Boolean, reflect: true })
  compact = false;

  /** Something is slotted into `controls`, so the selector chip renders even without options. */
  @property({ type: Boolean, attribute: "has-controls" })
  hasControls = false;

  private readonly handleCurrencyChange = (event: CustomEvent<{ value?: string }>) => {
    event.stopPropagation();
    const value = event.detail?.value ?? "";
    this.dispatchEvent(
      new CustomEvent("qm-currency-change", {
        bubbles: true,
        composed: true,
        detail: { value },
      }),
    );
  };

  private renderCurrencySelector(): TemplateResult {
    if (this.currencyOptions.length === 0) return html``;

    return html`
      <qm-lang
        part="currency"
        .value=${this.currencyValue}
        .options=${this.currencyOptions}
        .label=${this.currencyLabel}
        @qm-change=${this.handleCurrencyChange}
      ></qm-lang>
    `;
  }

  render() {
    const languageSelector =
      this.langOptions.length > 0
        ? html`<qm-lang
            part="lang"
            .value=${this.langValue}
            .options=${this.langOptions}
            .label=${this.langLabel}
          ></qm-lang>`
        : nothing;
    return html`
      <div part="frame" class="frame">
        <qm-image part="photo" class="photo" label="" aria-hidden="true"><slot name="photo"></slot></qm-image>
        <div part="scrim" class="scrim"></div>
        ${this.heroLabel ? html`<span part="hero-label" class="hero-label">${this.heroLabel}</span>` : ""}
        ${
          this.hasControls || this.langOptions.length > 0 || this.currencyOptions.length > 0
            ? html`
                <div part="lang-wrap" class="lang-wrap">
                  <div class="selectors">
                    <slot name="controls"></slot>${languageSelector} ${this.renderCurrencySelector()}
                  </div>
                </div>
              `
            : nothing
        }
        <div part="footer" class="footer">
          <qm-image part="logo" class="logo" label=${this.logoLabel}><slot name="logo"></slot></qm-image>
          <div class="text">
            <h1 class="name-heading"><qm-wordmark part="name" class="name" .text=${this.name}></qm-wordmark></h1>
            <span part="tagline" class="tagline">${this.tagline}</span>
          </div>
        </div>
      </div>
    `;
  }
}

export function defineQmHeroHeader() {
  defineQmImage();
  defineQmLang();
  defineQmWordmark();

  if (!customElements.get(QM_HERO_HEADER_TAG_NAME)) {
    customElements.define(QM_HERO_HEADER_TAG_NAME, QmHeroHeader);
  }
}

export type QmHeroHeaderArgs = Partial<
  Pick<
    QmHeroHeader,
    | "heroLabel"
    | "name"
    | "tagline"
    | "langValue"
    | "langOptions"
    | "langLabel"
    | "currencyValue"
    | "currencyOptions"
    | "currencyLabel"
    | "logoLabel"
    | "compact"
  >
>;

declare global {
  interface HTMLElementTagNameMap {
    "qm-hero-header": QmHeroHeader;
  }
}
