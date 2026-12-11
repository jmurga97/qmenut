import { QmDishRow } from "@qmenut/ui/components/qm-dish-row/react";
import { QmRecommendedList } from "@qmenut/ui/components/qm-recommended-list/react";

import { usePublicRouteLayout } from "~/shared/components/public-route-layout/public-route-layout-context";
import { getPhotoLayout } from "~/shared/lib/photo-layout";
import { responsivePhotoSource } from "~/shared/lib/photo-url";
import { DishAction } from "~/shared/ordering/cart";

import type {
  RecommendedContentViewModel,
  RecommendedDishViewModel,
} from "~/features/promos/types/highlights-view-model";

interface RecommendedListProps {
  content: RecommendedContentViewModel;
  onSelectDish: (dish: RecommendedDishViewModel, trigger: HTMLButtonElement) => void;
  showDishPhotos: boolean;
}

export function RecommendedList({ content, onSelectDish, showDishPhotos }: RecommendedListProps) {
  const emptyLabel = content.dishes.length === 0 ? content.emptyLabel : undefined;

  const { design } = usePublicRouteLayout();
  // Recommended dishes stay a list in every variant, so they use thumbnail sizing.
  const photoLayout = getPhotoLayout({ ...design, variants: { ...design.variants, dishes: "lines" } }).thumbnail;

  return (
    <QmRecommendedList value={{ emptyLabel }}>
      {content.dishes.map((dish) => {
        const source = responsivePhotoSource({
          canonicalUrl: dish.photoUrl,
          ...photoLayout,
          variants: dish.photoVariants,
        });

        return (
          <DishAction
            key={dish.rowKey}
            id={dish.rowKey}
            source="highlights"
            open={(trigger) => onSelectDish(dish, trigger)}
          >
            <button
              className="dish-trigger"

              onClick={(event) => onSelectDish(dish, event.currentTarget)}
              type="button"
            >
              <QmDishRow
                value={{
                  desc: dish.desc,
                  featured: dish.featured,
                  name: dish.name,
                  oldPrice: dish.oldPrice,
                  photo: showDishPhotos,
                  photoUrl: source?.src,
                  photoFallbackUrl: dish.photoUrl,
                  photoSrcSet: source?.srcSet,
                  photoSizes: source?.sizes,
                  price: dish.price,
                  prices: dish.prices,
                  tag: dish.badge?.compactText,
                }}
              />
            </button>
          </DishAction>
        );
      })}
    </QmRecommendedList>
  );
}
