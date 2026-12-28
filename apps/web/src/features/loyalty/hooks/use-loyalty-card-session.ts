import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";

import { getLoyaltyCardQueryOptions } from "~/features/loyalty/api/loyalty-query-options";
import { useLoyaltyCardToken } from "~/features/loyalty/hooks/use-loyalty-card-token";
import { getLoyaltyTarget } from "~/features/loyalty/loyalty-utils";
import { getTrpcErrorCode } from "~/lib/trpc-client";

import type { PendingRedemption } from "~/features/loyalty/types";
import type { TrpcOptionsProxy } from "~/lib/trpc-client";

interface LoyaltyCardSessionInput {
  host: string;
  pollIntervalMs?: number;
  trpc: TrpcOptionsProxy;
}

export function useLoyaltyCardSession({ host, pollIntervalMs, trpc }: LoyaltyCardSessionInput) {
  const queryClient = useQueryClient();
  const tokenState = useLoyaltyCardToken(host);
  const { clearToken } = tokenState;
  const cardOptions = getLoyaltyCardQueryOptions({
    cardToken: tokenState.token ?? "",
    host,
    pollIntervalMs,
    trpc,
  });
  const cardQuery = useQuery({
    ...cardOptions,
    enabled: tokenState.token !== null,
    retry: false,
  });
  const invalidSession = getTrpcErrorCode(cardQuery.error) === "UNAUTHORIZED";

  useEffect(() => {
    if (invalidSession) clearToken();
  }, [clearToken, invalidSession]);

  const refreshCard = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: cardOptions.queryKey });
  }, [cardOptions.queryKey, queryClient]);

  const setPendingRedemption = useCallback(
    (pendingRedemption: PendingRedemption | null) => {
      queryClient.setQueryData(cardOptions.queryKey, (current) => {
        if (!current) return current;
        return { ...current, pendingRedemption };
      });
    },
    [cardOptions.queryKey, queryClient],
  );

  const card = invalidSession ? null : (cardQuery.data ?? null);
  const consentRequired = card?.consentRequired === true;
  const target = card ? getLoyaltyTarget(card.rewards, card.card.stampsBalance) : 0;

  return {
    card,
    consentRequired,
    error: cardQuery.error && !invalidSession,
    loading: tokenState.token !== null && cardQuery.isLoading,
    target,
    token: tokenState.token,
    refreshCard,
    setPendingRedemption,
    setToken: tokenState.setToken,
  };
}
