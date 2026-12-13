import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Missing #root element in index.html');
}

// Placeholder: the real SPA (router, login, connection indicator) arrives in S0-15.
createRoot(rootElement).render(
  <StrictMode>
    <h1>Searud</h1>
  </StrictMode>,
);
