import { createRootRoute, Outlet } from '@tanstack/react-router';

export const Route = createRootRoute({ component: RootLayout });

function RootLayout() {
  return (
    <main className="shell">
      <h1 className="title">Searud</h1>
      <Outlet />
    </main>
  );
}
