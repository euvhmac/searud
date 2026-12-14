import { z } from 'zod';

// Disable Zod 4 JIT compilation before any schema runs so it never probes `Function("")` under the
// server's `script-src 'self'` CSP (S1 spec, 1.3 item 1 and R01).
z.config({ jitless: true });

export { z };
