// E-mail helpers shared by the logger, the login and the whitelist CLI (spec 2.2 and 2.5): the
// masking for logs, the one canonical form of an address, and the parser of the whitelist text.

/** Keeps at most two characters of `part`, never the whole of it, followed by `***`. */
function maskPart(part: string): string {
  const visible = Math.max(0, Math.min(2, part.length - 1));
  return `${part.slice(0, visible)}***`;
}

/**
 * Masks an e-mail for logs and CLI output: `joao.silva@example.com` becomes `jo***@ex***.com`.
 * The domain keeps everything after its first label (the public suffix), and anything that is
 * not shaped like an e-mail collapses to `***`. Spec 2.2: e-mails only appear masked.
 */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) return '***';

  const domain = email.slice(at + 1);
  const dot = domain.indexOf('.');
  const label = dot === -1 ? domain : domain.slice(0, dot);
  const suffix = dot === -1 ? '' : domain.slice(dot);
  return `${maskPart(email.slice(0, at))}@${maskPart(label)}${suffix}`;
}

// An e-mail inside free text. The last label must be letters only, so version specifiers such as
// `fastify@5.12.8` (they fill the stack traces) are not mistaken for addresses.
const EMAIL_IN_TEXT = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

/**
 * Masks every e-mail found in `text` (an error message, a stack trace, a database detail line such
 * as `Key (email)=(...) already exists`). The logger applies it to errors, because a failing query
 * carries its values. Already masked text passes through unchanged.
 */
export function maskEmailsInText(text: string): string {
  return text.replaceAll(EMAIL_IN_TEXT, (match) => maskEmail(match));
}

/** The one canonical form of an address, for storage and comparison: trimmed and lowercase. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// The format the whitelist accepts (spec 2.5): a name, one at sign and a domain with a dot, no spaces.
const EMAIL_FORMAT = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function isValidEmailFormat(email: string): boolean {
  return EMAIL_FORMAT.test(email);
}

/**
 * Result of reading the whitelist text. A bad entry is reported by the number of its line, never
 * by its text: the text is somebody's address and the report ends up in logs.
 */
export type ParsedEmailList =
  | { readonly ok: true; readonly emails: readonly string[] }
  | { readonly ok: false; readonly invalidLines: readonly number[] };

/**
 * Reads the text of the whitelist secret (`ALLOWED_EMAILS`): one address per line, but commas
 * also separate entries. Blank lines and lines that start with `#` are ignored. Addresses come
 * back normalized and without duplicates, in the order they first appear. An empty list is a valid
 * result here (`emails: []`); refusing it is up to the command that would wipe the whitelist.
 */
export function parseAllowedEmails(text: string): ParsedEmailList {
  const emails = new Set<string>();
  const invalidLines: number[] = [];

  // A leading BOM comes from Windows editors and would glue itself to the first address.
  const lines = text.replace(/^﻿/, '').split(/\r\n|\r|\n/);
  for (const [index, line] of lines.entries()) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue;

    let lineIsValid = true;
    for (const entry of line.split(',')) {
      const email = normalizeEmail(entry);
      if (email === '') continue; // a trailing comma
      if (isValidEmailFormat(email)) emails.add(email);
      else lineIsValid = false;
    }
    if (!lineIsValid) invalidLines.push(index + 1);
  }

  return invalidLines.length > 0 ? { ok: false, invalidLines } : { ok: true, emails: [...emails] };
}
