import { Link, useRouter } from '@tanstack/react-router';

/** Shown when a route's loader fails: in practice, when `GET /api/me` cannot be answered. */
export function RouteError() {
  const router = useRouter();
  return (
    <>
      <p className="notice" role="alert">
        Não foi possível falar com o servidor.
      </p>
      {/* Running the loaders again also clears the error, so no separate reset is needed. */}
      <button className="button" type="button" onClick={() => void router.invalidate()}>
        Tentar de novo
      </button>
    </>
  );
}

export function RouteNotFound() {
  return (
    <>
      <p>Página não encontrada.</p>
      <Link className="button" to="/">
        Voltar ao início
      </Link>
    </>
  );
}

/** Shown only when a loader takes longer than the router's pending threshold (1 s). */
export function RoutePending() {
  return <p className="muted">Carregando…</p>;
}
