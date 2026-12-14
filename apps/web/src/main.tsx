import { z } from '@searud/shared';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createAppRouter } from './router';
import './styles.css';

// Guarantee Zod 4 jitless mode before any route or schema parses, avoiding `Function("")` probes
// under the server's `script-src 'self'` CSP (S1 spec, 1.3 item 1).
z.config({ jitless: true });

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Missing #root element in index.html');
}

const router = createAppRouter();

createRoot(rootElement).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
