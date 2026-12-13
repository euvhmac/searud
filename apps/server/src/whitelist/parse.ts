// E-mail helpers shared by the logger and the whitelist. S0-12 only needs `maskEmail`; the
// normalization and the list parser of the whitelist (spec 2.5) are added here by S0-13.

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
