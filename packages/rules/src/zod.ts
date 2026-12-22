import { z } from '@searud/shared';

// Re-export the shared Zod instance configured with `z.config({ jitless: true })` so every schema
// in `@searud/rules` runs without dynamic code generation under the `script-src 'self'` CSP.
export { z };
