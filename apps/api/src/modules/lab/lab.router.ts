import { listAnnouncements, publishAnnouncement } from "@qmenut/db/repositories/notifications.repository";
import { PLAN_CODES } from "@qmenut/permissions";
import { z } from "zod";

import { getOverview } from "./lab-overview";
import { listParticipants } from "./lab-participants";
import {
  approveReferral,
  getReferral,
  listPayouts,
  listReferrals,
  markInProgress,
  markPaid,
  rejectReferral,
  saveNotes,
  searchRestaurants,
} from "./lab-review";
import { activateManualPlan, createCheckoutLink, listLabSubscriptions } from "./lab-subscriptions";
import { labProcedure, router } from "../../trpc/trpc";
import { labClubRouter } from "../club/club.router";
import { labOrderingRouter } from "../ordering/settings";
import { QUALIFYING_PAYMENT_CENTS } from "../referrals/referral-domain";
import { labIntakesRouter } from "../signup/onboarding.router";
import { labStandsRouter } from "../stands/stands.router";

const idSchema = z.string().trim().min(1).max(64);
const searchSchema = z.string().trim().max(100);
const participantsListInput = z.object({ search: searchSchema, page: z.number().int().min(0) });
const referralInput = z.object({ referralId: idSchema });

const referralsListInput = z.object({
  status: z.enum(["received", "in_progress", "approved", "rejected"]).nullable(),
  search: searchSchema,
});
const rejectInput = referralInput.extend({ reason: z.string().trim().min(3).max(300) });
const approveInput = referralInput.extend({
  restaurantId: idSchema,
  paymentCents: z.number().int().min(QUALIFYING_PAYMENT_CENTS, "Solo califica QMenut Business anual ($468)."),
  paymentDate: z.iso.date(),
  paymentReference: z.string().trim().min(3).max(120),
});
const notesInput = referralInput.extend({ notes: z.string().trim().max(2000) });
const markPaidInput = referralInput.extend({
  vesCents: z.number().int().positive(),
  rate: z
    .string()
    .trim()
    .regex(/^\d{1,6}(?:\.\d{1,6})?$/, "Usa un número, p. ej. 36.52"),
  reference: z.string().trim().min(3).max(120),
});

const planBranchInput = z.object({ restaurantId: idSchema, branchId: idSchema, planCode: z.enum(PLAN_CODES) });
const activateInput = planBranchInput.extend({
  status: z.enum(["trialing", "active"]),
  endsAt: z.iso.date().optional(),
  founder: z.boolean(),
});
const checkoutLinkInput = planBranchInput.extend({ planCode: z.literal("business") });

const subscriptionsRouter = router({
  list: labProcedure.query(({ ctx }) => listLabSubscriptions(ctx)),
  activate: labProcedure.input(activateInput).mutation(({ ctx, input }) => activateManualPlan({ ...ctx, ...input })),
  checkoutLink: labProcedure
    .input(checkoutLinkInput)
    .mutation(({ ctx, input }) => createCheckoutLink({ ...ctx, ...input })),
});

const referralsRouter = router({
  list: labProcedure.input(referralsListInput).query(({ ctx, input }) => listReferrals({ db: ctx.db, ...input })),
  get: labProcedure.input(referralInput).query(({ ctx, input }) => getReferral({ db: ctx.db, ...input })),
  restaurants: labProcedure
    .input(z.object({ query: searchSchema }))
    .query(({ ctx, input }) => searchRestaurants({ db: ctx.db, ...input })),
  markInProgress: labProcedure.input(referralInput).mutation(({ ctx, input }) => markInProgress({ ...ctx, ...input })),
  reject: labProcedure.input(rejectInput).mutation(({ ctx, input }) => rejectReferral({ ...ctx, ...input })),
  approve: labProcedure.input(approveInput).mutation(({ ctx, input }) => approveReferral({ ...ctx, ...input })),
  saveNotes: labProcedure.input(notesInput).mutation(({ ctx, input }) => saveNotes({ ...ctx, ...input })),
});

const payoutsRouter = router({
  list: labProcedure.query(({ ctx }) => listPayouts(ctx)),
  markPaid: labProcedure.input(markPaidInput).mutation(({ ctx, input }) => markPaid({ ...ctx, ...input })),
});

const announcementText = z.object({ title: z.string().trim().min(2).max(80), body: z.string().trim().min(2).max(500) });

// ponytail: one text for both admin languages; add an English pair when English-speaking restaurants exist.
const announcementsRouter = router({
  list: labProcedure.query(({ ctx }) => listAnnouncements(ctx.db)),
  publish: labProcedure
    .input(announcementText)
    .mutation(({ ctx, input }) => publishAnnouncement({ db: ctx.db, audience: {}, text: { es: input, en: input } })),
});

const participantsRouter = router({
  list: labProcedure.input(participantsListInput).query(({ ctx, input }) => listParticipants({ db: ctx.db, ...input })),
});

export const labRouter = router({
  ordering: labOrderingRouter,
  club: labClubRouter,
  intakes: labIntakesRouter,
  stands: labStandsRouter,
  me: labProcedure.query(({ ctx }) => ({ email: ctx.staffEmail, delivery: ctx.env.REFERRAL_DELIVERY })),
  overview: labProcedure.query(({ ctx }) => getOverview(ctx)),
  participants: participantsRouter,
  referrals: referralsRouter,
  payouts: payoutsRouter,
  announcements: announcementsRouter,
  subscriptions: subscriptionsRouter,
});
