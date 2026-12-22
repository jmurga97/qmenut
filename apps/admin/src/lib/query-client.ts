import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";

import { errorCode, isForbiddenError } from "./errors";
import { notifyError } from "./notifications";

/** The signed-in session, cached by the `_auth` route so navigations don't wait on the auth server. */
export const SESSION_KEY = ["auth", "session"];

/**
 * The session ended on the server while the panel was signed in: start over at login, without a toast.
 * The session query exists only inside `_auth` (its background recheck may already hold null), so /login can't loop.
 */
function endSession(error: unknown): boolean {
  if (errorCode(error) !== "UNAUTHORIZED" || !queryClient.getQueryState(SESSION_KEY)) return false;
  // A full load drops every cached view; until it lands, the other in-flight failures take this path too, silently.
  window.location.replace("/login");
  return true;
}

export const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (error) => {
      if (!endSession(error)) notifyError(error);
    },
  }),
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (endSession(error)) return;
      // FORBIDDEN on a read either redirects (no active restaurant) or renders RouteErrorState; a toast only duplicates it.
      if (query.state.data === undefined && !isForbiddenError(error)) notifyError(error);
    },
  }),
  defaultOptions: {
    queries: {
      retry: (failureCount, error) =>
        !isForbiddenError(error) && errorCode(error) !== "UNAUTHORIZED" && failureCount < 1,
      refetchOnReconnect: false,
      refetchOnWindowFocus: false,
    },
  },
});
