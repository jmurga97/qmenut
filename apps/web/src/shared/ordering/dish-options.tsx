import { priceLine, promotedVariantPrice, validGroup } from "@qmenut/db/domain/ordering";
import { QmOptionGroup } from "@qmenut/ui/components/qm-option-group/react";
import { Plus } from "@qmenut/ui/icons";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Quantity } from "./cart";
import { useCart } from "./cart-state";

import type { TFunction } from "i18next";
import type { PublicMenuDish } from "~/shared/public-menu/public-menu-types";

type Group = PublicMenuDish["variantGroups"][number];

function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((v) => v !== id) : [...ids, id];
}
const least = (g: Group) => Math.max(g.minSelect, Number(g.isRequired));
const most = (g: Group) => (g.selectionType === "single" ? 1 : Math.min(g.maxSelect ?? Infinity, g.options.length));
function rule(g: Group, t: TFunction) {
  const [min, max] = [least(g), most(g)];
  if (min === 0) return max < g.options.length ? t("order.upTo", { count: max }) : t("order.optional");
  return t(max === min ? "order.choose" : "order.atLeast", { count: min });
}
/** Choices of the dish sheet: groups in the `extras` slot, quantity and add in the pinned `actions` slot. */
export function DishOptions({ dish, close }: { dish: PublicMenuDish; close: () => void }) {
  const { t } = useTranslation();
  const cart = useCart();
  const [quantity, set] = useState(1);
  const [optionIds, options] = useState<string[]>([]);
  const [extraIds, extras] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const groupRefs = useRef(new Map<string, HTMLElement>());
  const line = { dishId: dish.id, quantity, optionIds, extraIds };
  const price = priceLine(dish, line);
  const groups = dish.variantGroups.toSorted((a, b) => least(b) - least(a));
  const chosenIn = (g: Group) => optionIds.filter((id) => g.options.some((o) => o.id === id));
  const delta = (cents: number) => {
    if (!cents) return "";
    return cents > 0 ? `+${cart.format(cents)}` : cart.format(cents);
  };
  function submit() {
    if (price) {
      cart.add(line, "modal");
      close();
      return;
    }
    setTried(true);
    const missing = groups.find((g) => !validGroup(g, chosenIn(g).length));
    if (missing) groupRefs.current.get(missing.id)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  return (
    <>
      <div className="dish-choices" slot="extras">
        {groups.map((g) => {
          const single = g.selectionType === "single";
          const members = new Set(g.options.map((o) => o.id));
          const chosen = chosenIn(g);
          const valid = validGroup(g, chosen.length);
          return (
            <QmOptionGroup
              key={g.id}
              ref={(el) => {
                if (el) groupRefs.current.set(g.id, el);
                else groupRefs.current.delete(g.id);
              }}
              label={g.name}
              rule={rule(g, t)}
              requiredLabel={least(g) > 0 ? t("order.required") : ""}
              done={valid}
              invalid={tried && !valid}
              single={single}
              maximum={most(g)}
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
            rule={t("order.optional")}
            options={dish.extras.map((e) => ({
              id: e.id,
              name: e.name,
              price: delta(e.price),
              selected: extraIds.includes(e.id),
            }))}
            onQmChange={(e) => extras((ids) => toggle(ids, e.detail.id))}
          />
        )}
      </div>
      <div className="dish-add" slot="actions">
        <Quantity quantity={quantity} set={set} />
        <button type="button" className="pickup-submit" disabled={cart.lines.length >= 30} onClick={submit}>
          <Plus className="order-icon" size={18} strokeWidth={2.25} />
          <span>{t("order.add")}</span>
          {price && (
            <>
              {" "}
              <span>· {cart.format(price.lineTotal)}</span>
            </>
          )}
        </button>
      </div>
    </>
  );
}
