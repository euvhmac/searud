import { createLink } from '@tanstack/react-router';
import { LinkButton } from './ui/Button';

/**
 * A link to a route of the SPA that looks like a button: the router's `Link` (it navigates with no
 * page load) wearing the `LinkButton` art. A link to a server route, like the login, stays a plain
 * `LinkButton` with an `href`.
 */
export const RouterLinkButton = createLink(LinkButton);
