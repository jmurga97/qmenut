import { getLocalDayAndMinute } from "@qmenut/db/domain/local-time";
import { availableAt, pickupTimes, priceLine, reportedAmount, reportedKinds } from "@qmenut/db/domain/ordering";
import { isPromotionLikeActiveNow } from "@qmenut/db/domain/promotions";
import {
  branchOrdering,
  hours,
  insertOrder,
  orderingCategories,
  withLines,
} from "@qmenut/db/repositories/ordering.repository";
import { orders } from "@qmenut/db/schema/ordering";
import { hasFeature } from "@qmenut/permissions";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, notInArray, or } from "drizzle-orm";
import { z } from "zod";

import { expireDue, transition } from "./lifecycle";
import { announce, orderToken, tokenHash } from "./messages";
import { controls, fakePayments, operator, paymentAccount } from "./settings";
import { abandonCheckout, authorize, checkout, refreshCheckout } from "./stripe-checkout";
import { publicProcedure, router } from "../../trpc/trpc";
import { getPublicMenu } from "../public-menu/get-public-menu";
import { resolveTenantFromRequest } from "../tenant/resolve-tenant";

import type { Action } from "./lifecycle";
import type { OrderContext } from "./messages";
import type { BranchInfo } from "./settings";
import type { PublicTenant } from "@qmenut/db/domain/tenant";

const id = z.string().min(1).max(128);
const ids = z.array(id).max(100);
const lineInput = z.object({ dishId: id, optionIds: ids, extraIds: ids, quantity: z.number().int().min(1).max(20) });
const pickupInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("asap") }),
  z.object({ kind: z.literal("at"), at: z.number().int() }),
]);
const listInput = z.object({ filter: z.enum(["active", "done"]).optional(), day: z.iso.date().optional() });
const contactInput = z.object({
  name: z.string().trim().min(1).max(80),
  phone: z
    .string()
    .trim()
    .max(24)
    .transform((v) => v.replaceAll(/[ ().-]/g, "").replace(/^00/, "+"))
    .pipe(z.string().regex(/^(?:\+?[1-9]\d{5,14}|04\d{9})$/)),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
});
const reportedPayment = z.object({
  option: z.literal("reported"),
  method: z.enum(reportedKinds),
  reference: z.string().trim().min(4).max(40),
});
const paymentChoice = z.discriminatedUnion("option", [
  z.object({ option: z.enum(["online", "in_person"]) }),
  reportedPayment,
]);
const placeInput = z.object({
  lines: z.array(lineInput).min(1).max(30),
  pickup: pickupInput,
  contact: contactInput,
  note: z.string().trim().max(200).optional(),
  fulfillment: z.literal("pickup"),
  payment: paymentChoice,
  expectedTotal: z.number().int().nonnegative(),
  locale: z.string().max(20),
});
type Guest = OrderContext & { info: BranchInfo; tenant: PublicTenant };
/** Staff tap to call and emails show it: a bare Spanish (nine digits) or Venezuelan (04…) number gets its prefix. */
function internationalPhone(phone: string, country: string) {
  if (country === "VEN" && /^04\d{9}$/.test(phone)) return `+58${phone.slice(1)}`;
  return country === "ESP" && /^\d{9}$/.test(phone) ? `+34${phone}` : phone;
}
function invalid(message: string): never {
  throw new TRPCError({ code: "BAD_REQUEST", message });
}
const guest = publicProcedure
  .input(z.object({ host: z.string().min(1).max(256) }))
  .use(async ({ ctx, input, next }) => {
    const tenant = await resolveTenantFromRequest({ ...ctx, host: input.host });
    if (!tenant) throw new TRPCError({ code: "NOT_FOUND" });
    await expireDue(ctx, tenant.branchId);
    const info = await branchOrdering(ctx.db, tenant.branchId);
    if (!info) throw new TRPCError({ code: "NOT_FOUND" });
    return next({ ctx: { ...ctx, info, tenant } });
  });
const byToken = guest
  .input(z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }))
  .use(async ({ ctx, input, next }) => {
    const hash = await tokenHash(input.token);
    const order = await ctx.db
      .select()
      .from(orders)
      .where(and(eq(orders.branchId, ctx.tenant.branchId), eq(orders.tokenHash, hash)))
      .get();
    if (!order) throw new TRPCError({ code: "NOT_FOUND" });
    return next({ ctx: { ...ctx, order } });
  });

async function status(ctx: Guest) {
  const { settings, branch, timeZone } = ctx.info;
  const enabled = Boolean(settings?.accessGranted && settings.isEnabled && ["ESP", "VEN"].includes(ctx.info.country));
  const paused = Boolean(settings?.pausedAt);
  const times = pickupTimes({
    nowMs: Date.now(),
    timeZone,
    schedules: enabled && !paused ? await hours(ctx.db, branch.id) : [],
    prepMinutes: settings?.prepMinutes ?? 20,
  });
  return {
    ...times,
    enabled,
    paused,
    payOnline: Boolean(settings?.payOnline && paymentAccount(ctx.env, ctx.info)),
    payInPerson: Boolean(settings?.payInPerson),
    reported: ctx.info.country === "VEN" ? (settings?.reportedMethods ?? null) : null,
  };
}

async function quote(ctx: Guest, { input, pickupAt }: { input: z.infer<typeof placeInput>; pickupAt: number }) {
  const {
    db,
    tenant,
    info: { timeZone },
  } = ctx;
  const nowMs = Date.now();
  const menu = await getPublicMenu({ ...ctx, locale: input.locale, nowMs });
  if (!menu?.publicFeatures.ordering.enabled) invalid("CLOSED");
  const dishes = new Map(menu.categories.flatMap((c) => c.dishes).map((d) => [d.id, d]));
  const categories = await orderingCategories(db, tenant.branchId);
  const now = getLocalDayAndMinute({ timeZone, nowMs });
  const pickup = getLocalDayAndMinute({ timeZone, nowMs: pickupAt });
  const lines = input.lines.map((line) => {
    const dish = dishes.get(line.dishId);
    const category = categories.find((c) => c.id === dish?.categoryId);
    if (!dish || !category || category.closedForOrdering || !availableAt(dish, now) || !availableAt(dish, pickup))
      invalid("UNAVAILABLE");
    if (
      hasFeature([tenant.planCode], "menu.schedules") &&
      !isPromotionLikeActiveNow({
        promotion: { ...category, isRecurring: true, startsAt: null, endsAt: null },
        timeZone,
        nowMs: pickupAt,
      })
    )
      invalid("UNAVAILABLE");
    return priceLine(dish, line) ?? invalid("UNAVAILABLE");
  });
  const total = lines.reduce((n, l) => n + l.lineTotal, 0);
  if (total !== input.expectedTotal) invalid("PRICE_CHANGED");
  return { menu, lines, total };
}
/** Money changes hands before the food: never for nothing, and a reported method needs an amount to ask for. */
function payable(input: {
  payment: z.infer<typeof paymentChoice>;
  total: number;
  currency: string;
  rate: string | null;
}) {
  const { payment, ...amount } = input;
  if (payment.option === "in_person") return true;
  if (amount.total === 0) return false;
  if (payment.option !== "reported") return true;
  return Boolean(reportedAmount({ kind: payment.method, ...amount }));
}
async function place(ctx: Guest, input: z.infer<typeof placeInput>) {
  const state = await status(ctx);
  const pickupAt = input.pickup.kind === "at" ? input.pickup.at : state.asap;
  if (!pickupAt || !state.enabled || state.paused || (input.pickup.kind === "at" && !state.slots.includes(pickupAt)))
    invalid("CLOSED");
  const { payment } = input;
  const online = payment.option === "online";
  const reported = payment.option === "reported" ? payment : null;
  const offered = { online: state.payOnline, in_person: state.payInPerson, reported: Boolean(state.reported) };
  if (!offered[payment.option] || (reported && !state.reported?.[reported.method])) invalid("PAYMENT_UNAVAILABLE");
  const { menu, lines, total } = await quote(ctx, { input, pickupAt });
  const host = menu.branch.customDomain;
  const rate = menu.vesExchangeRate;
  if (!host || !payable({ payment, total, currency: menu.sourceCurrency, rate })) invalid("PAYMENT_UNAVAILABLE");
  const orderId = crypto.randomUUID();
  const token = await orderToken(ctx.env, orderId);
  const now = Date.now();
  const { restaurantId, branchId } = ctx.tenant;
  const order = await insertOrder(ctx.db, {
    order: {
      id: orderId,
      restaurantId,
      branchId,
      localDay: state.localDay,
      fulfillment: "pickup",
      status: online ? "awaiting_payment" : "received",
      paymentOption: payment.option,
      paymentMethod: reported?.method,
      paymentReference: reported?.reference,
      contactName: input.contact.name,
      contactEmail: input.contact.email,
      contactPhone: internationalPhone(input.contact.phone, ctx.info.country),
      note: input.note,
      pickupAt,
      isAsap: input.pickup.kind === "asap",
      currency: menu.sourceCurrency,
      total,
      // Staff and guest see the same bolívar amount the guest was asked to send.
      vesRate: menu.vesPricesEnabled || reported?.method === "pago_movil" ? rate : null,
      locale: menu.language.effective,
      tokenHash: await tokenHash(token),
      stripeAccountId: online ? paymentAccount(ctx.env, ctx.info) : null,
      expiresAt: online ? null : now + 600_000,
      createdAt: now,
      updatedAt: now,
    },
    lines,
  }).catch((error: unknown) => {
    if (
      String(error).includes("orders.number") ||
      (error instanceof Error && String(error.cause).includes("orders.number"))
    )
      throw new TRPCError({ code: "TOO_MANY_REQUESTS" });
    throw error;
  });
  if (!online) await announce(ctx, { order });
  return {
    token,
    number: shown(order.number),
    pickupAt: order.pickupAt,
    status: order.status,
    checkoutUrl: online ? await checkout(ctx, { order, host, token, lines }) : null,
  };
}

/** Unpaid checkouts hold a placeholder number (≤ 0) that nobody should see. */
function shown(number: number) {
  return number > 0 ? number : null;
}
export const orderingRouter = router({
  status: guest.query(({ ctx }) => status(ctx)),
  place: guest.input(placeInput).mutation(async ({ ctx, input }) => {
    const ip =
      ctx.request.headers.get("cf-connecting-ip") ??
      ctx.request.headers.get("x-forwarded-for")?.split(",")[0] ??
      "unknown";
    const limits = await Promise.all([
      ctx.env.ORDER_LIMITER.limit({ key: ip }),
      ctx.env.ORDER_EMAIL_LIMITER.limit({ key: ctx.tenant.branchId + (await tokenHash(input.contact.email)) }),
    ]);
    if (limits.some((r) => !r.success)) throw new TRPCError({ code: "TOO_MANY_REQUESTS" });
    return place(ctx, input);
  }),
  get: byToken.query(async ({ ctx, input }) => {
    const { db, info } = ctx;
    const { order, checkoutUrl } = await refreshCheckout(ctx, { order: ctx.order, token: input.token });
    if (!order) throw new TRPCError({ code: "NOT_FOUND" });
    const [row] = await withLines(db, [order]);
    const {
      number,
      status,
      fulfillment,
      paymentOption,
      paymentMethod,
      paymentReference,
      paidAt,
      refundedAt,
      pickupAt,
      isAsap,
      lines,
      currency,
      total,
      expiresAt,
    } = row;
    return {
      number: shown(number),
      status,
      checkoutUrl,
      fulfillment,
      paymentOption,
      paymentMethod,
      paymentReference,
      branch: { name: info.branch.name, address: info.branch.address, phone: info.branch.phone },
      canCancel: status === "received" && !order.pendingAction,
      vesRate: order.vesRate,
      paid: Boolean(paidAt),
      refunded: Boolean(refundedAt),
      pickupAt,
      isAsap,
      lines,
      currency,
      total,
      expiresAt,
    };
  }),
  cancel: byToken.mutation(({ ctx }) =>
    ctx.order.status === "awaiting_payment"
      ? abandonCheckout(ctx, ctx.order)
      : transition(ctx, { order: ctx.order, action: "guestCancel" }),
  ),
  devCompletePayment: byToken.mutation(async ({ ctx }) => {
    if (
      !fakePayments(ctx.env, ctx.info.branch.customDomain) ||
      ctx.order.stripeAccountId !== "local" ||
      ctx.order.status !== "awaiting_payment"
    )
      throw new TRPCError({ code: "NOT_FOUND" });
    await authorize(ctx, { order: ctx.order, intent: "local" });
  }),
});
const active = ["received", "accepted", "ready"] as const;
const actionInput = z.object({ id, pickupAt: z.number().int().optional() });
function staffAction(action: Action) {
  return operator.input(actionInput).mutation(async ({ ctx, input }) => {
    const order = await ctx.db
      .select()
      .from(orders)
      .where(and(eq(orders.branchId, ctx.branchId), eq(orders.id, input.id)))
      .get();
    if (!order) throw new TRPCError({ code: "NOT_FOUND" });
    if (
      input.pickupAt !== undefined &&
      (action !== "accept" || ![10, 20, 30].includes((input.pickupAt - order.pickupAt) / 60_000))
    )
      invalid("INVALID_TIME");
    await transition(ctx, { order, action, pickupAt: input.pickupAt, handledBy: ctx.tenant.membershipId });
  });
}
export const adminOrderingRouter = router({
  ...controls,
  list: operator.input(listInput).query(async ({ ctx, input }) => {
    await expireDue(ctx, ctx.branchId);
    const day = input.day ?? getLocalDayAndMinute({ timeZone: ctx.info.timeZone, nowMs: Date.now() }).date;
    const open = inArray(orders.status, [...active]);
    const done = and(eq(orders.localDay, day), notInArray(orders.status, ["awaiting_payment", ...active]));
    const rows = await ctx.db
      .select()
      .from(orders)
      .where(
        and(eq(orders.branchId, ctx.branchId), input.filter ? { active: open, done }[input.filter] : or(open, done)),
      )
      .orderBy(desc(orders.createdAt));
    const current = await branchOrdering(ctx.db, ctx.branchId);
    return {
      rows: await withLines(ctx.db, rows),
      timeZone: ctx.info.timeZone,
      pausedBy: current?.settings?.pausedBy ?? null,
      access: Boolean(current?.settings?.accessGranted),
      isEnabled: Boolean(current?.settings?.isEnabled),
    };
  }),
  accept: staffAction("accept"),
  reject: staffAction("reject"),
  markReady: staffAction("markReady"),
  markCollected: staffAction("markCollected"),
  markNotCollected: staffAction("markNotCollected"),
  cancel: staffAction("cancel"),
});
