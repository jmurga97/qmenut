import { i18n } from "~/lib/i18n";
import { ImageGalleryControl } from "~/shared/images/image-gallery-control";

import { useBranchForm } from "../branch-form-context-value";

export function GallerySection() {
  const { controller } = useBranchForm();
  const { hasGallery } = controller;
  return (
    <section className="admin-editor-section">
      <h2 className={"ming-section__title"}>{i18n.t("branch___Galería de la sucursal")}</h2>
      <div className="admin-branch-media-grid">
        <ImageGalleryControl
          coverOnly={!hasGallery}
          disabled={controller.pending}
          drafts={controller.gallery.drafts}
          error={controller.gallery.error}
          label={i18n.t("branch___Galería de la sucursal")}
          onAdd={controller.gallery.addFiles}
          onMove={controller.gallery.move}
          onRemove={controller.gallery.remove}
          onReplace={controller.gallery.replace}
        />
      </div>
      {hasGallery ? null : (
        <p className="admin-copy">
          {i18n.t("branch___Con el plan Básico puedes subir tu logo y una foto de portada.")}
        </p>
      )}
    </section>
  );
}
