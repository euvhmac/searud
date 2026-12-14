import { createRootRoute, Outlet, useMatch } from '@tanstack/react-router';

export const Route = createRootRoute({ component: RootLayout });

function RootLayout() {
  // The design system page has a layout of its own (I2 spec, 6), so it is not wrapped in the
  // provisional shell of the S0. I2-08 retires the shell for everyone and this check goes with it.
  const isDesignSystem = useMatch({ from: '/design-system', shouldThrow: false }) !== undefined;
  if (isDesignSystem) {
    return <Outlet />;
  }
  return (
    <main className="shell">
      <h1 className="title">Searud</h1>
      <Outlet />
    </main>
  );
}
