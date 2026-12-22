import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { trpc } from "~/lib/trpc";

import {
  getBillingOverviewQueryOptions,
  getChangePlanMutationOptions,
  getCheckoutMutationOptions,
  getConnectStripeMutationOptions,
  getPaymentsAccountQueryOptions,
  getPortalMutationOptions,
  getStartTrialMutationOptions,
} from "../api";

import type { PlanCode } from "@qmenut/permissions";

export function useBillingController() {
  const { data: overview } = useSuspenseQuery(getBillingOverviewQueryOptions({ trpc }));
  const checkout = useMutation(getCheckoutMutationOptions({ trpc }));
  const changePlan = useMutation(getChangePlanMutationOptions({ trpc }));
  const portal = useMutation(getPortalMutationOptions({ trpc }));
  const startTrial = useMutation(getStartTrialMutationOptions({ trpc }));
  return {
    overview,
    busy: checkout.isPending || changePlan.isPending || portal.isPending || startTrial.isPending,
    changePlan: (branchId: string, planCode: PlanCode) => changePlan.mutate({ branchId, planCode }),
    openPortal: () => portal.mutate(),
    subscribe: (branchId: string, planCode: PlanCode) => checkout.mutate({ branchId, planCode }),
    startTrial: (branchId: string) => startTrial.mutate({ branchId }),
  };
}

// Stripe turns card payments on a few seconds after onboarding ends, so the first read on return is often still pending.
const RETURN_POLL_MS = 3000;
const RETURN_POLL_LIMIT_MS = 60_000;

export function usePaymentsController() {
  const [polling, setPolling] = useState(() => new URLSearchParams(window.location.search).get("connect") === "return");
  useEffect(() => {
    if (!polling) return;
    const timer = setTimeout(() => setPolling(false), RETURN_POLL_LIMIT_MS);
    return () => clearTimeout(timer);
  }, [polling]);
  const { data: account } = useSuspenseQuery({
    ...getPaymentsAccountQueryOptions({ trpc }),
    refetchInterval: (query) => polling && query.state.data?.status === "pending" && RETURN_POLL_MS,
  });
  const connect = useMutation(getConnectStripeMutationOptions({ trpc }));
  return {
    account,
    busy: connect.isPending,
    checking: polling && account.status === "pending",
    connect: () => connect.mutate(),
  };
}
