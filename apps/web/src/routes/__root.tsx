import { createRootRoute, Outlet } from '@tanstack/react-router';

// Every route draws its own screen: the title screen fills the window, the pages of text sit in a
// `PageShell`, and the design system page has a layout of its own. So the root adds nothing.
export const Route = createRootRoute({ component: Outlet });
