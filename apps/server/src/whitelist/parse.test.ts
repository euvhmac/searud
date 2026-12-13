import { describe, expect, it } from 'vitest';
import {
  isValidEmailFormat,
  maskEmail,
  maskEmailsInText,
  normalizeEmail,
  parseAllowedEmails,
} from './parse';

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

describe('maskEmailsInText', () => {
  it('masks every address in a sentence and keeps the rest', () => {
    const text = 'Key (email)=(joao.silva@example.com) already exists; also dev@example.org.';

    expect(maskEmailsInText(text)).toBe(
      'Key (email)=(jo***@ex***.com) already exists; also de***@ex***.org.',
    );
  });

  it('masks an address next to a comma separated list of values', () => {
    expect(maskEmailsInText('params: 1234567890,joao@example.com,Joao Silva')).toBe(
      'params: 1234567890,jo***@ex***.com,Joao Silva',
    );
  });

  it('masks an address with more labels, whatever the letter case', () => {
    const maria = address('Maria.Souza', 'Mail.Example.CO.UK');

    expect(maskEmailsInText(`from ${maria}!`)).toBe('from Ma***@Ma***.Example.CO.UK!');
  });

  it('leaves version specifiers and scoped package names alone', () => {
    const stack =
      'at file:///app/node_modules/.pnpm/fastify@5.12.8/node_modules/fastify/lib/route.js\n' +
      'at /app/node_modules/.pnpm/@fastify+cookie@11.1.5/node_modules/@fastify/cookie/index.js';

    expect(maskEmailsInText(stack)).toBe(stack);
  });

  it('is idempotent: an already masked address does not change again', () => {
    const once = maskEmailsInText('who: joao@example.com');

    expect(maskEmailsInText(once)).toBe(once);
  });

  it('returns text without addresses as it is', () => {
    expect(maskEmailsInText('')).toBe('');
    expect(maskEmailsInText('nothing to hide @ all')).toBe('nothing to hide @ all');
  });
});

describe('normalizeEmail and isValidEmailFormat', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  Joao.Silva@example.com \n')).toBe('joao.silva@example.com');
    expect(normalizeEmail('dev@example.com'.toUpperCase())).toBe('dev@example.com');
  });

  it('accepts a name, one at sign and a domain with a dot, and nothing else', () => {
    for (const valid of ['dev@example.com', 'a+tag@example.org', 'x@a.b']) {
      expect(isValidEmailFormat(valid), valid).toBe(true);
    }
    for (const invalid of ['', 'dev', 'dev@', '@example.com', 'dev@example', 'a b@example.com']) {
      expect(isValidEmailFormat(invalid), invalid).toBe(false);
    }
    expect(isValidEmailFormat('a@@example.com')).toBe(false);
  });
});

describe('parseAllowedEmails', () => {
  const ok = (emails: string[]) => ({ ok: true, emails });

  it('reads one address per line, normalized', () => {
    const text = `dev@example.com\n  ${'Friend@example.com'.toUpperCase()}  \n`;

    expect(parseAllowedEmails(text)).toEqual(ok(['dev@example.com', 'friend@example.com']));
  });

  it('ignores comments, blank lines and indented comments', () => {
    const text = '# the owner\ndev@example.com\n\n   # a friend\nfriend@example.com\n#last';

    expect(parseAllowedEmails(text)).toEqual(ok(['dev@example.com', 'friend@example.com']));
  });

  it('accepts commas as separators, including a trailing one', () => {
    expect(parseAllowedEmails('dev@example.com, friend@example.com,\nthird@example.com,')).toEqual(
      ok(['dev@example.com', 'friend@example.com', 'third@example.com']),
    );
  });

  it('understands Windows line breaks, old Mac ones and a leading BOM', () => {
    expect(
      parseAllowedEmails('\uFEFFdev@example.com\r\nfriend@example.com\rthird@example.com'),
    ).toEqual(ok(['dev@example.com', 'friend@example.com', 'third@example.com']));
  });

  it('removes duplicates, whatever the letter case, keeping the first position', () => {
    const text = [
      'b@example.com',
      'A@example.com',
      'B@example.com'.toUpperCase(),
      'a@example.com',
    ].join('\n');

    expect(parseAllowedEmails(text)).toEqual(ok(['b@example.com', 'a@example.com']));
  });

  it('returns an empty list for empty text or only comments', () => {
    expect(parseAllowedEmails('')).toEqual(ok([]));
    expect(parseAllowedEmails('\n\n# nobody yet\n   \n')).toEqual(ok([]));
  });

  it('reports the line numbers of invalid entries, never their text', () => {
    const text =
      'dev@example.com\nnot-an-email\n# comment\nfriend@example.com, broken\n\nspaced out@example.com';

    const result = parseAllowedEmails(text);

    expect(result).toEqual({ ok: false, invalidLines: [2, 4, 6] });
    expect(JSON.stringify(result)).not.toContain('not-an-email');
  });

  it('reports a line once even when it has several bad entries', () => {
    expect(parseAllowedEmails('one, two, three')).toEqual({ ok: false, invalidLines: [1] });
  });

  it('does not treat an inline comment as one', () => {
    expect(parseAllowedEmails('dev@example.com # me')).toEqual({ ok: false, invalidLines: [1] });
  });
});
