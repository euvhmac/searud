import { createFileRoute } from '@tanstack/react-router';
import { DesignSystemPage } from '../design-system/DesignSystemPage';

// Public on purpose, like /privacidade: no loader, so this page never calls /api/me and never
// opens the /ws. It holds no data of anyone (only tokens and the art, which is public in the
// repo), it runs in `pnpm dev` without the server, and the owner can send the link to the friends
// who master so they can give their opinion. It is not linked from `/`.
export const Route = createFileRoute('/design-system')({
  component: DesignSystemPage,
});
