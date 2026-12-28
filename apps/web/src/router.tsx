import { QueryClient } from "@tanstack/react-query";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { createIsomorphicFn, getGlobalStartContext } from "@tanstack/react-start";
import { getNavigationViewTransition } from "./lib/navigation-transition";
import { routeTree } from "./routeTree.gen";

const getContentSecurityPolicyNonce = createIsomorphicFn()
  .server(() => getGlobalStartContext()?.nonce)
  .client(
    () =>
      document.querySelector<HTMLMetaElement>('meta[property="csp-nonce"]')?.content ?? undefined,
  );

export type RouterContext = {
  /** One client per router: per request on the server, one for the session in the browser. */
  queryClient: QueryClient;
};

/**
 * Unused data stays cached this long, so returning to a page shows it at once while it refetches.
 * Browser only: on the server, a finite time would hold each request's cache in memory.
 */
const browserCacheTimeMs = 30 * 60 * 1_000;

function createQueryClient() {
  if (typeof document === "undefined") return new QueryClient();
  return new QueryClient({ defaultOptions: { queries: { gcTime: browserCacheTimeMs } } });
}

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    context: { queryClient: createQueryClient() } satisfies RouterContext,

    scrollRestoration: true,
    defaultViewTransition: getNavigationViewTransition(),
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    ssr: {
      nonce: getContentSecurityPolicyNonce(),
    },
  });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
