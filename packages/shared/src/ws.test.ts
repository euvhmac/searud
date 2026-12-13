import { describe, expect, it } from 'vitest';
import { WsDiagnosticMessageSchema } from './index';

describe('WsDiagnosticMessageSchema', () => {
  it('accepts hello with a version', () => {
    const result = WsDiagnosticMessageSchema.safeParse({ type: 'hello', version: 'dev' });
    expect(result.success).toBe(true);
    if (result.success && result.data.type === 'hello') {
      expect(result.data.version).toBe('dev');
    }
  });

  it.each(['ping', 'pong'])('accepts %s', (type) => {
    expect(WsDiagnosticMessageSchema.safeParse({ type }).success).toBe(true);
  });

  it.each([
    ['hello without a version', { type: 'hello' }],
    ['hello with an empty version', { type: 'hello', version: '' }],
    ['an unknown type', { type: 'chat', text: 'hi' }],
    ['a missing type', { version: 'dev' }],
    ['a non-string type', { type: 1 }],
    ['a string instead of an object', 'ping'],
    ['null', null],
  ])('rejects %s', (_label, value) => {
    expect(WsDiagnosticMessageSchema.safeParse(value).success).toBe(false);
  });
});
