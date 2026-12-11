import { priceLine, promotedVariantPrice, validGroup } from "@qmenut/db/domain/ordering";
import { QmOptionGroup } from "@qmenut/ui/components/qm-option-group/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Quantity } from "./cart";
import { useCart } from "./cart-state";

import type { PublicMenuDish } from "~/shared/public-menu/public-menu-types";

function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id];
}
export function DishOptions({ dish, close }: { dish: PublicMenuDish; close: () => void }) {
  const { t } = useTranslation();
  const cart = useCart();
  const [quantity, set] = useState(1);
  const [optionIds, options] = useState<string[]>([]);
  const [extraIds, extras] = useState<string[]>([]);
  const line = { dishId: dish.id, quantity, optionIds, extraIds };
  const price = priceLine(dish, line);
  const delta = (cents: number) => {
    if (!cents) return "";
    return cents > 0 ? `+${cart.format(cents)}` : cart.format(cents);
  };
  return (
    <div className="pickup-stack" slot="extras">
      {dish.variantGroups.map((g) => {
        const single = g.selectionType === "single";
        const members = new Set(g.options.map((o) => o.id));
        const chosen = optionIds.filter((id) => members.has(id));
        const required = Math.max(g.minSelect, Number(g.isRequired));
        return (
          <QmOptionGroup
            key={g.id}
            label={g.name}
            hint={validGroup(g, chosen.length) ? "" : `${t("order.required")} · ${required}`}
            single={single && required > 0}
            maximum={single ? 1 : (g.maxSelect ?? Infinity)}
            options={g.options.map((o) => ({
              id: o.id,
              name: o.name,
              selected: chosen.includes(o.id),
              price: delta(
                promotedVariantPrice({ dish, priceDelta: o.priceDelta }) -
                  (dish.promotion?.effectiveUnitPrice ?? dish.price),
              ),
            }))}
            onQmChange={({ detail: { id } }) =>
              options((ids) =>
                single && !ids.includes(id) ? [...ids.filter((v) => !members.has(v)), id] : toggle(ids, id),
              )
            }
          />
        );
      })}
      {dish.extras.length > 0 && (
        <QmOptionGroup
          label={t("menu.extrasLabel")}
          options={dish.extras.map((e) => ({
            id: e.id,
            name: e.name,
            price: delta(e.price),
            selected: extraIds.includes(e.id),
          }))}
          onQmChange={(e) => extras((ids) => toggle(ids, e.detail.id))}
        />
      )}
      <div className="pickup-row">
        <Quantity quantity={quantity} set={set} />
        <button
          type="button"
          className="pickup-submit"
          disabled={!price || cart.lines.length >= 30}
          onClick={() => {
            cart.add(line, "modal");
            close();
          }}
        >
          {t("order.add")}
          {price && ` · ${cart.format(price.lineTotal)}`}
        </button>
      </div>
    </div>
  );
}
