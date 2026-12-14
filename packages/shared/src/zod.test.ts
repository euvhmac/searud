import { describe, expect, it } from 'vitest';
import { z } from './index';

describe('Zod configuration', () => {
  it('enables jitless mode on import to comply with script-src CSP', () => {
    expect(z.config().jitless).toBe(true);
  });
});
