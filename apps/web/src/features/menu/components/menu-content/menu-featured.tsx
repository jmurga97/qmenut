import { QmFeatured } from "@qmenut/ui/components/qm-featured/react";
import { useNavigate, useRouter, useSearch } from "@tanstack/react-router";

import { track } from "~/lib/analytics/posthog";
import { usePublicRouteLayout } from "~/shared/components/public-route-layout/public-route-layout-context";
import { getPhotoLayout } from "~/shared/lib/photo-layout";
import { responsivePhotoSource } from "~/shared/lib/photo-url";
import { DishAction } from "~/shared/ordering/cart";

import type { QmFeaturedValue } from "@qmenut/ui/components/qm-featured/react";
import type { MenuDishViewModel, SelectDishInput } from "~/shared/public-menu/menu-view-model";

interface MenuFeaturedProps {
  featured: MenuDishViewModel | null;
  featuredLabel: string;
  featuredPromo: QmFeaturedValue | null;
  featuredPromoId: string | null;
  onSelectDish: (input: SelectDishInput) => void;
  showDishPhotos: boolean;
}

export function MenuFeatured({
  featured,
  featuredLabel,
  featuredPromo,
  featuredPromoId,
  onSelectDish,
  showDishPhotos,
}: MenuFeaturedProps) {
  const { design } = usePublicRouteLayout();
  const hasHeroHeader = design.variants.header === "hero";
  // Only a stacked featured photo under a text header can be the page's LCP.
  const isLcpCandidate = !hasHeroHeader && design.variants.featured === "stack";
  const source = responsivePhotoSource({
    canonicalUrl: featured?.photoUrl,
    ...getPhotoLayout(design).featured,
    variants: featured?.photoVariants,
  });
  const navigate = useNavigate();
  const router = useRouter();
  const search = useSearch({ from: "/{-$locale}" });

  function preloadHighlights() {
    void router.preloadRoute({
      to: "/{-$locale}/destacados",
      params: (prev) => prev,
      search,
    });
  }

  function handlePromoSelect() {
    track("promo_opened", { name: featuredPromo?.name, promotion_id: featuredPromoId, source: "featured" });
    void navigate({ to: "/{-$locale}/destacados", params: (prev) => prev, search });
  }

  return (
    <>
      {featured ? (
        <DishAction
          key={featured.rowKey}
          id={featured.rowKey}
          source="featured"
          open={(trigger) => onSelectDish({ dish: featured, source: "featured", trigger })}
        >
          <button
            type="button"
            className="dish-trigger menu-featured-frame"
            onClick={(event) => onSelectDish({ dish: featured, source: "featured", trigger: event.currentTarget })}
          >
            <QmFeatured
              layout={design.variants.featured}
              value={{
                desc: featured.desc,
                name: featured.name,
                oldPrice: featured.oldPrice,
                photo: showDishPhotos,
                photoUrl: source?.src,
                photoFallbackUrl: featured.photoUrl,
                photoFetchPriority: isLcpCandidate ? "high" : "auto",
                photoLoading: hasHeroHeader ? "lazy" : "eager",
                photoSrcSet: source?.srcSet,
                photoSizes: source?.sizes,
                price: featured.price,
                prices: featured.prices,
                secondaryTag: featured.featured ? featuredLabel : undefined,
                tag: featured.badge?.compactText,
              }}
            />
          </button>
        </DishAction>
      ) : null}
      {featuredPromo ? (
        <button
          type="button"
          className="dish-trigger"
          onPointerEnter={preloadHighlights}
          onFocus={preloadHighlights}
          onTouchStart={preloadHighlights}
          onClick={handlePromoSelect}
        >
          <QmFeatured layout={design.variants.featured} value={featuredPromo} />
        </button>
      ) : null}
    </>
  );
}
