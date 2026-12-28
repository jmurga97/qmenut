import { priceLine } from "@qmenut/db/domain/ordering";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useRouteContext, useSearch } from "@tanstack/react-router";
import { createContext, useContext, useMemo, useState, useSyncExternalStore } from "react";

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
/** `parse` turns whatever an older version or another script left in storage into a usable value; null when empty. */
export function useLocal<T>(key: string, parse: (stored: unknown) => T): T {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  let stored: unknown = null;
  try {
    stored = raw ? JSON.parse(raw) : null;
  } catch {
    // Unreadable storage counts as empty.
  }
  return parse(stored);
}
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");
function isSelection(line: unknown): line is Selection {
  return (
    isRecord(line) &&
    typeof line.dishId === "string" &&
    typeof line.quantity === "number" &&
    Number.isInteger(line.quantity) &&
    line.quantity > 0 &&
    line.quantity <= 20 &&
    isStrings(line.optionIds) &&
    isStrings(line.extraIds)
  );
}
const parseSelections = (stored: unknown): Selection[] =>
  Array.isArray(stored) ? stored.filter((line) => isSelection(line)) : [];
export function useCartState() {
  const { host } = useTenantContext();
  const trpc = useAppTrpc();
  const { locale, effectiveLocale } = useRouteContext({ from: "/{-$locale}" });
  const { showcase } = useSearch({ from: "/{-$locale}" });
  const query = useSuspenseQuery(getPublicMenuQueryOptions({ trpc, host, locale }));
  const menu = query.data;
  const branch = menu?.branch;
  const key = `qm-cart:${branch?.id}`;
  const stored = useLocal(key, parseSelections);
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
  const items = stored.filter((line) => dishes.has(line.dishId)).slice(0, 30);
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
/** While an online order awaits payment its dishes wait here, out of the cart, so nothing gets ordered twice. */
export interface Handed {
  token: string;
  items: Selection[];
}
export function parseHanded(stored: unknown): Handed | null {
  return isRecord(stored) && typeof stored.token === "string"
    ? { token: stored.token, items: parseSelections(stored.items) }
    : null;
}
export function handedOver(cartKey: string) {
  return `${cartKey}:checkout`;
}
/** "Pago sin completar" while Checkout sits open; "Comprobando el pago" only while a payment settles. */
export function statusKey(order: { status: string; checkoutUrl: string | null }) {
  return order.checkoutUrl ? "order.unpaid" : `order.${order.status}`;
}
/** Statuses in which the guest still has something to wait for. */
export const ongoing: string[] = ["awaiting_payment", "received", "accepted", "ready"];
/** An order placed on this device: only the token and what "Mis pedidos" shows, no contact data. */
export interface SavedOrder {
  token: string;
  number?: number;
  pickupAt?: number;
}
function isSavedOrder(order: unknown): order is SavedOrder {
  return (
    isRecord(order) &&
    typeof order.token === "string" &&
    ["number", "undefined"].includes(typeof order.number) &&
    ["number", "undefined"].includes(typeof order.pickupAt)
  );
}
const parseSavedOrders = (stored: unknown): SavedOrder[] =>
  Array.isArray(stored) ? stored.filter((order) => isSavedOrder(order)) : [];
const parseLegacyTokens = (stored: unknown): string[] =>
  isRecord(stored) && isStrings(stored.tokens) ? stored.tokens : [];
/** Orders placed on this device, newest first. Tokens kept by the old "remember" checkbox are folded in. */
export function useSavedOrders() {
  const { key } = useCart();
  const ordersKey = key.replace("qm-cart:", "qm-orders:");
  const list = useLocal(ordersKey, parseSavedOrders);
  const legacy = useLocal(`${key}:remember`, parseLegacyTokens);
  const known = new Set(list.map((o) => o.token));
  const old = legacy.filter((t) => !known.has(t));
  const orders: SavedOrder[] = [...list, ...old.map((token) => ({ token }))].slice(0, 10);
  function save(order: SavedOrder) {
    saveLocal(ordersKey, [order, ...orders.filter((o) => o.token !== order.token)].slice(0, 10));
  }
  function forget(token: string) {
    saveLocal(
      ordersKey,
      list.filter((o) => o.token !== token),
    );
  }
  return { orders, save, forget };
}
/** The newest order of the last 12 h while the server still calls it ongoing; polled only while the tab is visible. */
export function useActiveOrder() {
  const { host } = useCart();
  const trpc = useAppTrpc();
  const latest = useSavedOrders().orders[0];
  // Read once per mount: a page left open past the 12 h simply polls until the server says the order is over.
  const [now] = useState(Date.now);
  const query = useQuery(
    trpc.ordering.get.queryOptions(
      { host, token: latest?.token ?? "" },
      {
        enabled: Boolean(latest?.pickupAt && latest.pickupAt > now - 12 * 3_600_000),
        retry: false,
        refetchInterval: (q) => (q.state.data && ongoing.includes(q.state.data.status) ? 30_000 : false),
      },
    ),
  );
  const order = query.data;
  if (!latest || !order || !ongoing.includes(order.status)) return null;
  return { ...order, token: latest.token };
}
export const CartContext = createContext<ReturnType<typeof useCartState> | null>(null);
export function useCart() {
  const cart = useContext(CartContext);
  if (!cart) throw new Error("Missing CartProvider");
  return cart;
}
