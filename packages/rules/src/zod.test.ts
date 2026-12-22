import { describe, expect, it } from 'vitest';
import { z as rootZ } from './index';
import { z } from './zod';

describe('Zod jitless wiring', () => {
  it('enables jitless mode when importing from ./zod', () => {
    expect(z.config().jitless).toBe(true);
  });

  it('exposes the same jitless instance from the package root', () => {
    expect(rootZ).toBe(z);
    expect(rootZ.config().jitless).toBe(true);
  });

  it('validates strict objects cleanly in jitless mode', () => {
    const schema = z.strictObject({ id: z.string().min(1) });
    expect(schema.parse({ id: 'bleeding' })).toEqual({ id: 'bleeding' });
    expect(schema.safeParse({ id: 'bleeding', extra: true }).success).toBe(false);
  });
});
