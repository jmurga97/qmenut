import { getLocalDayAndMinute } from "./local-time";

import type { PublicBranchSchedule } from "../models/branch";
import type { PublicDish, PublicDishVariantGroup } from "../models/public-menu";

export interface Selection {
  dishId: string;
  optionIds: string[];
  extraIds: string[];
  quantity: number;
}

type Local = ReturnType<typeof getLocalDayAndMinute>;
function inWindow(local: Local, window: { dayOfWeek: number; startMinute: number; endMinute: number }) {
  const { dayOfWeek, startMinute, endMinute } = window;
  if (startMinute < endMinute)
    return local.isoDay === dayOfWeek && local.minute >= startMinute && local.minute < endMinute;
  return (
    (local.isoDay === dayOfWeek && local.minute >= startMinute) ||
    (local.isoDay === (dayOfWeek % 7) + 1 && local.minute < endMinute)
  );
}
export function availableAt(dish: PublicDish, local: Local) {
  return dish.availabilityWindows.length === 0 || dish.availabilityWindows.some((window) => inWindow(local, window));
}
export function pickupTimes({
  nowMs,
  timeZone,
  schedules,
  prepMinutes,
}: {
  nowMs: number;
  timeZone: string;
  schedules: Omit<PublicBranchSchedule, "id">[];
  prepMinutes: number;
}) {
  const today = getLocalDayAndMinute({ nowMs, timeZone });
  const windows = schedules.map((s) => ({
    dayOfWeek: s.dayOfWeek,
    startMinute: s.openMinute,
    endMinute: s.closeMinute,
  }));
  const open = (time: Local) => windows.some((w) => inWindow(time, w));
  const earliest = Math.ceil(nowMs / 60_000) * 60_000 + prepMinutes * 60_000;
  const first = getLocalDayAndMinute({ nowMs: earliest, timeZone });
  const asap = open(today) && first.date === today.date && open(first) ? earliest : null;
  const slots: number[] = [];
  // Walk instants, including both occurrences of an hour when the clocks change.
  for (let at = earliest + ((15 - (first.minute % 15)) % 15) * 60_000; at < nowMs + 26 * 3_600_000; at += 900_000) {
    const local = getLocalDayAndMinute({ nowMs: at, timeZone });
    if (local.date !== today.date) break;
    if (open(local)) slots.push(at);
  }
  return { asap, slots, localDay: today.date };
}

export function validGroup(group: PublicDishVariantGroup, count: number) {
  const min = Math.max(group.isRequired ? 1 : 0, group.minSelect);
  return count >= min && count <= (group.selectionType === "single" ? 1 : (group.maxSelect ?? group.options.length));
}

export function priceLine(dish: PublicDish, line: Selection) {
  const { quantity, optionIds, extraIds } = line;
  if (line.dishId !== dish.id || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) return null;
  const options = new Set(optionIds),
    extras = new Set(extraIds);
  if (options.size !== optionIds.length || extras.size !== extraIds.length) return null;
  const choices: { group: string; option: string; priceDelta: number }[] = [];
  for (const group of dish.variantGroups) {
    const selected = group.options.filter((o) => options.delete(o.id));
    if (!validGroup(group, selected.length)) return null;
    for (const option of selected)
      choices.push({ group: group.name, option: option.name, priceDelta: option.priceDelta });
  }
  const priceDelta = choices.reduce((sum, c) => sum + c.priceDelta, 0);
  let extraPrice = 0;
  for (const extra of dish.extras)
    if (extras.delete(extra.id)) {
      choices.push({ group: "", option: extra.name, priceDelta: extra.price });
      extraPrice += extra.price;
    }
  if (options.size > 0 || extras.size > 0) return null;
  const unitPrice = promotedVariantPrice({ dish, priceDelta }) + extraPrice;
  const lineTotal = unitPrice * quantity;
  if (unitPrice < 0 || !Number.isSafeInteger(lineTotal)) return null;
  return { dishId: dish.id, name: dish.name, quantity, choices, unitPrice, lineTotal };
}

/**
 * Mirrors v_dish_promotion_prices per variant: the view prices the base (cheapest, delta 0)
 * variant; percentage promotions scale every variant, fixed-price ones only replace the base.
 */
export function promotedVariantPrice({ dish, priceDelta }: { dish: PublicDish; priceDelta: number }): number {
  const { promotion } = dish;
  const regular = dish.price + priceDelta;
  if (!promotion) return regular;
  if (priceDelta === 0) return promotion.effectiveUnitPrice;
  const scales =
    promotion.type === "percentage_discount" || (promotion.type === "happy_hour" && promotion.specialPrice === null);
  return scales ? Math.round((regular * (100 - (promotion.percentage ?? 0))) / 100) : regular;
}
