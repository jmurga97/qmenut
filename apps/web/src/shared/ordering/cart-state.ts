import { priceLine } from "@qmenut/db/domain/ordering";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useRouteContext, useSearch } from "@tanstack/react-router";
import { createContext, useContext, useMemo, useSyncExternalStore } from "react";

import { track } from "~/lib/analytics/posthog";
import { useAppTrpc } from "~/shared/hooks/use-app-trpc";
import { useTenantContext } from "~/shared/hooks/use-tenant-context";
import { createPriceFormatter } from "~/shared/lib/price-formatter";
import { getPublicMenuQueryOptions } from "~/shared/public-menu/public-menu-query-options";

import type { Selection } from "@qmenut/db/domain/ordering";
import type { PublicMenuDish } from "~/shared/public-menu/public-menu-types";

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("qm-cart", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("qm-cart", listener);
  };
}
const memory = new Map<string, string>();
function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}
export function saveLocal(key: string, data: unknown) {
  const value = JSON.stringify(data);
  try {
    localStorage.setItem(key, value);
  } catch {
    memory.set(key, value);
  }
  window.dispatchEvent(new Event("qm-cart"));
}
export function useLocal<T>(key: string, fallback: T) {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  try {
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function validLine(line: Selection) {
  return (
    line &&
    Number.isInteger(line.quantity) &&
    line.quantity > 0 &&
    line.quantity <= 20 &&
    Array.isArray(line.optionIds) &&
    Array.isArray(line.extraIds)
  );
}
export function useCartState() {
  const { host } = useTenantContext();
  const trpc = useAppTrpc();
  const { locale, effectiveLocale } = useRouteContext({ from: "/{-$locale}" });
  const { showcase } = useSearch({ from: "/{-$locale}" });
  const query = useSuspenseQuery(getPublicMenuQueryOptions({ trpc, host, locale }));
  const menu = query.data;
  const branch = menu?.branch;
  const key = `qm-cart:${branch?.id}`;
  const stored = useLocal<Selection[]>(key, []);
  const dishes = useMemo(() => {
    const ordering = menu?.publicFeatures.ordering;
    if (!menu || !ordering?.enabled || showcase) return new Map<string, PublicMenuDish>();
    return new Map(
      menu.categories
        .filter((c) => !ordering.closedCategoryIds.includes(c.id))
        .flatMap((c) => c.dishes)
        .map((d) => [d.id, d]),
    );
  }, [menu, showcase]);
  const items = (Array.isArray(stored) ? stored : [])
    .filter((line) => validLine(line) && dishes.has(line.dishId))
    .slice(0, 30);
  const lines = items.map((line) => {
    const dish = dishes.get(line.dishId)!;
    return { line, dish, price: priceLine(dish, line) };
  });
  const total = lines.reduce((n, l) => n + (l.price?.lineTotal ?? 0), 0);
  const count = items.reduce((n, l) => n + l.quantity, 0);
  const format = createPriceFormatter(effectiveLocale, menu?.sourceCurrency ?? "EUR");
  function add(line: Selection, source: string) {
    const dish = dishes.get(line.dishId);
    const price = dish && priceLine(dish, line);
    if (!price) return;
    const match = items.find(
      (l) =>
        l.dishId === line.dishId &&
        l.quantity + line.quantity <= 20 &&
        JSON.stringify(l.optionIds) === JSON.stringify(line.optionIds) &&
        JSON.stringify(l.extraIds) === JSON.stringify(line.extraIds),
    );
    if (match) match.quantity += line.quantity;
    else if (items.length < 30) items.push(line);
    else return;
    saveLocal(key, items);
    track("cart_item_added", { dish_id: line.dishId, source });
  }
  function change(index: number, quantity: number) {
    saveLocal(
      key,
      items.map((item, i) => (i === index ? { ...item, quantity } : item)).filter((l) => l.quantity > 0),
    );
  }
  return {
    items,
    dishes,
    lines,
    total,
    count,
    add,
    change,
    format,
    key,
    host,
    locale,
    effectiveLocale,
    branch,
    menu,
    refresh: query.refetch,
  };
}
export const CartContext = createContext<ReturnType<typeof useCartState> | null>(null);
export function useCart() {
  const cart = useContext(CartContext);
  if (!cart) throw new Error("Missing CartProvider");
  return cart;
}
