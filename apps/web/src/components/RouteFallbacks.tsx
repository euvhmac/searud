import { useRouter } from '@tanstack/react-router';
import { PageShell } from './PageShell';
import { RouterLinkButton } from './RouterLinkButton';
import { Button } from './ui/Button';
import { Notification } from './ui/Notification';

/**
 * What a failed loader says and the way out. It does not choose where it sits: the title screen
 * puts it over the scene (routes/index.tsx) and every other route inside the `PageShell`.
 */
export function RouteErrorContent() {
  const router = useRouter();
  return (
    <>
      <Notification tone="error">Não foi possível falar com o servidor.</Notification>
      {/* Running the loaders again also clears the error, so no separate reset is needed. */}
      <Button onClick={() => void router.invalidate()}>Tentar de novo</Button>
    </>
  );
}

/** Shown when a route's loader fails: in practice, when `GET /api/me` cannot be answered. */
export function RouteError() {
  return (
    <PageShell>
      <div className="route-fallback">
        <RouteErrorContent />
      </div>
    </PageShell>
  );
}

export function RouteNotFound() {
  return (
    <PageShell>
      <div className="route-fallback">
        <p>Página não encontrada.</p>
        <RouterLinkButton to="/">Voltar ao início</RouterLinkButton>
      </div>
    </PageShell>
  );
}

/** Shown only when a loader takes longer than the router's pending threshold (1 s). */
export function RoutePending() {
  return (
    <PageShell>
      <p className="muted">Carregando…</p>
    </PageShell>
  );
}
