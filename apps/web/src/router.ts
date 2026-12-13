import { createRouter, type RouterHistory } from '@tanstack/react-router';
import { RouteError, RouteNotFound, RoutePending } from './components/RouteFallbacks';
import { routeTree } from './routeTree.gen';

/** A factory (not a singleton) so tests can build a router on a memory history. */
export function createAppRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    history,
    defaultErrorComponent: RouteError,
    defaultNotFoundComponent: RouteNotFound,
    defaultPendingComponent: RoutePending,
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
