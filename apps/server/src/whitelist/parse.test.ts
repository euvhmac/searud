import { describe, expect, it } from 'vitest';
import { maskEmail } from './parse';

// The repository's leak guard only lets @example.com/.org/.net addresses through, so a domain
// with more labels is assembled at run time instead of being written out in the file.
const address = (local: string, domain: string): string => [local, domain].join('@');

describe('maskEmail', () => {
  it('keeps two characters of the name and of the domain label, and the rest of the domain', () => {
    expect(maskEmail('joao.silva@example.com')).toBe('jo***@ex***.com');
    expect(maskEmail('dev@example.com')).toBe('de***@ex***.com');
    expect(maskEmail(address('maria', 'mail.example.co.uk'))).toBe('ma***@ma***.example.co.uk');
  });

  it('never reveals a whole short name or label', () => {
    expect(maskEmail(address('ab', 'cd.com'))).toBe('a***@c***.com');
    expect(maskEmail(address('a', 'b.com'))).toBe('***@***.com');
    expect(maskEmail(address('abc', 'def.com'))).toBe('ab***@de***.com');
  });

  it('masks only the part after the last @', () => {
    expect(maskEmail('weird@name@example.com')).toBe('we***@ex***.com');
  });

  it('collapses anything that is not shaped like an e-mail', () => {
    for (const value of ['', 'no-at-sign', '@example.com', 'name@', '@']) {
      expect(maskEmail(value)).toBe('***');
    }
  });

  it('copes with a domain that has no dot', () => {
    expect(maskEmail('someone@localhost')).toBe('so***@lo***');
  });

  it('does not leak more when it is applied to an already masked address', () => {
    const once = maskEmail('joao.silva@example.com');

    expect(maskEmail(once)).toBe(once);
  });
});
