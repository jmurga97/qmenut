import { html, LitElement, nothing } from "lit";
import { property } from "lit/decorators.js";

import componentStylesText from "./styles.css?inline";
import { qmHostResetStyles } from "../../../internal/base-styles";
import { createComponentStyles } from "../../../internal/component-styles";
import { restorePhotoFallback } from "../../../internal/photo-fallback";
import { defineQmBadge } from "../../atoms/qm-badge";
import { defineQmPrice, renderPriceColumns } from "../../atoms/qm-price";

import type { QmPriceColumn } from "../../atoms/qm-price";

export const QM_FEATURED_TAG_NAME = "qm-featured";

const componentStyles = createComponentStyles(componentStylesText);

/**
 * Featured-dish card: optional photo, tags, name, description, and price. `layout` is the theme's
 * `featured` variant: `stack` puts the photo on top, `side` and `minimal` beside the text (`minimal`
 * drops the card chrome through tokens). The tag composes `qm-badge` and maps its local tag tokens
 * into the atom's customization variables. Reuses `qm-price` for price — that atom's
 * font-size is fixed (not configurable), so
 * this molecule renders slightly larger than the design's literal spec; accepted since
 * overriding a child atom's internals is out of bounds (see CONTRIBUTING.md RULE 12).
 */
export interface QmFeaturedValue {
  name: string;
  desc: string;
  price: string;
  oldPrice?: string;
  prices?: QmPriceColumn[];
  tag?: string;
  secondaryTag?: string;
  photo: boolean;
  photoFetchPriority?: "auto" | "high" | "low";
  photoLoading?: "eager" | "lazy";
  photoUrl?: string;
  photoFallbackUrl?: string;
  photoSrcSet?: string;
  photoSizes?: string;
}

export type QmFeaturedLayout = "stack" | "side" | "minimal";

export class QmFeatured extends LitElement {
  static styles = [qmHostResetStyles, componentStyles];

  @property({ reflect: true })
  layout: QmFeaturedLayout = "side";

  @property({ attribute: false })
  value?: QmFeaturedValue;

  private readonly handlePhotoError = (event: Event) => {
    restorePhotoFallback(event.currentTarget as HTMLImageElement, this.value?.photoFallbackUrl);
  };

  private renderPhoto() {
    if (!this.value?.photoUrl) return html``;
    return html`
      <img
        src=${this.value.photoUrl}
        @error=${this.handlePhotoError}
        srcset=${this.value.photoSrcSet ?? nothing}
        sizes=${this.value.photoSizes ?? nothing}
        alt=""
        loading=${this.value.photoLoading ?? "eager"}
        fetchpriority=${this.value.photoFetchPriority ?? "auto"}
        decoding="async"
      />
    `;
  }

  render() {
    const photoImage = this.renderPhoto();
    const tags = this.renderTags();

    return html`
      <div part="card" class=${this.layout === "stack" ? "card card--stack" : "card"}>
        ${this.value?.photo ? html` <span part="photo" class="photo">${photoImage}</span> ` : nothing}
        <div class="body">
          ${tags}
          <div part="name" class="name">${this.value?.name ?? ""}</div>
          <div part="desc" class="desc">${this.value?.desc ?? ""}</div>
          ${
            this.value?.prices?.length
              ? renderPriceColumns(this.value.prices)
              : html`<qm-price
                  part="price"
                  .value=${this.value?.price ?? ""}
                  .oldValue=${this.value?.oldPrice}
                ></qm-price>`
          }
        </div>
      </div>
    `;
  }

  private renderTags() {
    if (!this.value?.tag && !this.value?.secondaryTag) return html``;

    const primaryTag = this.renderTag({ className: "tag", part: "tag", text: this.value?.tag });
    const secondaryTag = this.renderTag({
      className: "tag tag--secondary",
      part: "secondary-tag",
      text: this.value?.secondaryTag,
    });

    return html` <div part="tags" class="tags">${primaryTag} ${secondaryTag}</div> `;
  }

  private renderTag({ className, part, text }: { className: string; part: string; text?: string }) {
    if (!text) return html``;

    return html`<qm-badge part=${part} class=${className} .text=${text}></qm-badge>`;
  }
}

export function defineQmFeatured() {
  defineQmBadge();
  defineQmPrice();

  if (!customElements.get(QM_FEATURED_TAG_NAME)) {
    customElements.define(QM_FEATURED_TAG_NAME, QmFeatured);
  }
}

export type QmFeaturedArgs = Partial<Pick<QmFeatured, "layout" | "value">>;

declare global {
  interface HTMLElementTagNameMap {
    "qm-featured": QmFeatured;
  }
}
