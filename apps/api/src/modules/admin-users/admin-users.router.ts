import {
  createRestaurantUser,
  deleteRestaurantUser,
  getRestaurantUser,
  listRestaurantUsers,
  setRestaurantUserActive,
  updateRestaurantUserInviteStatus,
  updateRestaurantUserRole,
} from "@qmenut/db/repositories/admin-users.repository";
import { getRestaurantById } from "@qmenut/db/repositories/restaurants.repository";
import { isInternalSupportEmail } from "@qmenut/permissions";
import * as Sentry from "@sentry/cloudflare";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { userInviteEmail } from "../../lib/email/account-emails";
import { sendEmail } from "../../lib/email/email";
import { featureProcedure, router } from "../../trpc/trpc";
import { requirePermission } from "../admin-tenant/require-permission";

import type { RuntimeEnv } from "../../config/env/schema";

const manageableRoleSchema = z.enum(["admin", "staff"]);
const membershipIdSchema = z.object({ membershipId: z.string().trim().min(1) });
const createUserSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email().trim().max(320),
  roleCode: manageableRoleSchema,
});
const updateRoleSchema = membershipIdSchema.extend({ roleCode: manageableRoleSchema });
const setActiveSchema = membershipIdSchema.extend({ isActive: z.boolean() });

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function assertEditableMembership(roleCode: string, email: string): void {
  if (isInternalSupportEmail(email)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "La cuenta interna de soporte está protegida" });
  }
  if (roleCode === "owner") {
    throw new TRPCError({ code: "FORBIDDEN", message: "La membresía owner está protegida" });
  }
}

async function getRestaurantName(
  restaurantId: string,
  db: Parameters<typeof getRestaurantById>[0]["db"],
): Promise<string> {
  const restaurant = await getRestaurantById({ db, restaurantId });
  if (!restaurant) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Restaurante no encontrado" });
  }

  return restaurant.name;
}

interface InviteResult {
  errorCode: "EMAIL_SEND_FAILED" | null;
}

/** Never throws: the panel shows a failed invitation and lets the owner send it again. */
async function sendInvite(env: RuntimeEnv, email: Parameters<typeof sendEmail>[1]): Promise<InviteResult> {
  try {
    await sendEmail(env, email);
    return { errorCode: null };
  } catch (error) {
    Sentry.captureException(error, { tags: { module: "user-invite" } });
    return { errorCode: "EMAIL_SEND_FAILED" };
  }
}

function skipInviteEmailDelivery(recipientEmail: string): InviteResult {
  console.log("Envío de invitación omitido fuera de producción", { recipientEmail });
  return { errorCode: null };
}

async function sendAndPersistInvite({
  db,
  email,
  emailDeliveryEnabled,
  env,
  membershipId,
  panelUrl,
  restaurantId,
  restaurantName,
  userName,
}: {
  db: Parameters<typeof getRestaurantById>[0]["db"];
  email: string;
  emailDeliveryEnabled: boolean;
  env: RuntimeEnv;
  membershipId: string;
  panelUrl: string;
  restaurantId: string;
  restaurantName: string;
  userName: string;
}) {
  const attemptAt = Date.now();
  const result = emailDeliveryEnabled
    ? await sendInvite(env, { to: email, ...userInviteEmail({ panelUrl, restaurantName, userName }) })
    : skipInviteEmailDelivery(email);
  const persisted = await updateRestaurantUserInviteStatus({
    db,
    inviteLastAttemptAt: attemptAt,
    inviteLastErrorCode: result.errorCode,
    inviteSentAt: result.errorCode ? null : Date.now(),
    inviteStatus: result.errorCode ? "failed" : "sent",
    membershipId,
    restaurantId,
  });

  if (!persisted) {
    console.error("No se pudo guardar el estado de invitación", { errorCode: "INVITE_STATE_PERSIST_FAILED" });
  }

  return result;
}

const usersProcedure = featureProcedure("users");

export const adminUsersRouter = router({
  list: usersProcedure.query(async ({ ctx }) => {
    requirePermission(ctx.tenant, "users.manage");
    return listRestaurantUsers({ db: ctx.db, restaurantId: ctx.tenant.restaurantId });
  }),

  create: usersProcedure.input(createUserSchema).mutation(async ({ ctx, input }) => {
    requirePermission(ctx.tenant, "users.manage");
    const email = normalizeEmail(input.email);
    if (isInternalSupportEmail(email)) {
      throw new TRPCError({ code: "FORBIDDEN", message: "El correo está reservado para soporte interno" });
    }
    const created = await createRestaurantUser({
      db: ctx.db,
      email,
      name: input.name,
      restaurantId: ctx.tenant.restaurantId,
      roleCode: input.roleCode,
    });

    if (!created.created) {
      return { created: false, invitation: { errorCode: null, status: created.user.inviteStatus }, user: created.user };
    }

    const restaurantName = await getRestaurantName(ctx.tenant.restaurantId, ctx.db);
    const invitation = await sendAndPersistInvite({
      db: ctx.db,
      email: created.user.email,
      emailDeliveryEnabled: ctx.env.NODE_ENV === "production",
      env: ctx.env,
      membershipId: created.user.membershipId,
      panelUrl: new URL("/login", ctx.env.ADMIN_APP_URL).href,
      restaurantId: ctx.tenant.restaurantId,
      restaurantName,
      userName: created.user.name,
    });
    const user =
      (await getRestaurantUser({
        db: ctx.db,
        membershipId: created.user.membershipId,
        restaurantId: ctx.tenant.restaurantId,
      })) ?? created.user;

    return { created: true, invitation: { errorCode: invitation.errorCode, status: user.inviteStatus }, user };
  }),

  updateRole: usersProcedure.input(updateRoleSchema).mutation(async ({ ctx, input }) => {
    requirePermission(ctx.tenant, "users.manage");
    const membership = await getRestaurantUser({
      db: ctx.db,
      membershipId: input.membershipId,
      restaurantId: ctx.tenant.restaurantId,
    });
    if (!membership) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Membresía no encontrada" });
    }
    assertEditableMembership(membership.roleCode, membership.email);
    await updateRestaurantUserRole({
      db: ctx.db,
      membershipId: input.membershipId,
      roleCode: input.roleCode,
      restaurantId: ctx.tenant.restaurantId,
    });
    return getRestaurantUser({ db: ctx.db, membershipId: input.membershipId, restaurantId: ctx.tenant.restaurantId });
  }),

  setActive: usersProcedure.input(setActiveSchema).mutation(async ({ ctx, input }) => {
    requirePermission(ctx.tenant, "users.manage");
    if (!input.isActive && input.membershipId === ctx.tenant.membershipId) {
      throw new TRPCError({ code: "FORBIDDEN", message: "No puedes desactivar tu propia membresía" });
    }
    const membership = await getRestaurantUser({
      db: ctx.db,
      membershipId: input.membershipId,
      restaurantId: ctx.tenant.restaurantId,
    });
    if (!membership) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Membresía no encontrada" });
    }
    assertEditableMembership(membership.roleCode, membership.email);
    await setRestaurantUserActive({
      db: ctx.db,
      isActive: input.isActive,
      membershipId: input.membershipId,
      restaurantId: ctx.tenant.restaurantId,
    });
    return getRestaurantUser({ db: ctx.db, membershipId: input.membershipId, restaurantId: ctx.tenant.restaurantId });
  }),

  remove: usersProcedure.input(membershipIdSchema).mutation(async ({ ctx, input }) => {
    requirePermission(ctx.tenant, "users.manage");
    if (input.membershipId === ctx.tenant.membershipId) {
      throw new TRPCError({ code: "FORBIDDEN", message: "No puedes eliminar tu propia membresía" });
    }
    const membership = await getRestaurantUser({
      db: ctx.db,
      membershipId: input.membershipId,
      restaurantId: ctx.tenant.restaurantId,
    });
    if (!membership) throw new TRPCError({ code: "NOT_FOUND", message: "Membresía no encontrada" });
    assertEditableMembership(membership.roleCode, membership.email);
    if (
      membership.isActive ||
      !(await deleteRestaurantUser({
        db: ctx.db,
        membershipId: input.membershipId,
        restaurantId: ctx.tenant.restaurantId,
      }))
    ) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Desactiva la membresía antes de eliminarla" });
    }
  }),

  resendInvite: usersProcedure.input(membershipIdSchema).mutation(async ({ ctx, input }) => {
    requirePermission(ctx.tenant, "users.manage");
    const membership = await getRestaurantUser({
      db: ctx.db,
      membershipId: input.membershipId,
      restaurantId: ctx.tenant.restaurantId,
    });
    if (!membership) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Membresía no encontrada" });
    }
    assertEditableMembership(membership.roleCode, membership.email);
    if (!membership.isActive) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Solo puedes reenviar acceso a membresías activas" });
    }

    const restaurantName = await getRestaurantName(ctx.tenant.restaurantId, ctx.db);
    const invitation = await sendAndPersistInvite({
      db: ctx.db,
      email: membership.email,
      emailDeliveryEnabled: ctx.env.NODE_ENV === "production",
      env: ctx.env,
      membershipId: membership.membershipId,
      panelUrl: new URL("/login", ctx.env.ADMIN_APP_URL).href,
      restaurantId: ctx.tenant.restaurantId,
      restaurantName,
      userName: membership.name,
    });
    const user =
      (await getRestaurantUser({
        db: ctx.db,
        membershipId: membership.membershipId,
        restaurantId: ctx.tenant.restaurantId,
      })) ?? membership;

    return { invitation: { errorCode: invitation.errorCode, status: user.inviteStatus }, user };
  }),
});
