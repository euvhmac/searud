#!/usr/bin/env bash
# Fails when a tracked file contains data that must never be public (spec 7.1, DP-39).
#
# The repository is public and a leaked secret is not undone by a new commit, so this guard
# blocks the obvious cases: e-mail addresses of people, billing account IDs, organization and
# folder IDs, private key headers, service account key files and Google OAuth client secrets.
# It prints only `file:line`, never the matched value, so the CI log does not leak it either.
#
# Usage, from anywhere inside the repository:  bash .github/scripts/check-no-sensitive.sh
# Exit codes: 0 = clean, 1 = sensitive data found, 2 = the guard itself could not run (fail closed).
#
# Placeholders that pass: user@example.com (also .org and .net), 000000-000000-000000 and the
# exceptions listed next to each rule below.
set -euo pipefail
export LC_ALL=C # byte-wise matching: [A-F] never matches lowercase letters, whatever the locale

root="$(git rev-parse --show-toplevel)" || {
  echo "::error::Not inside a git repository."
  exit 2
}
cd "${root}"

# Skipped: lock files (their hashes are not IDs) and this guard with its test (they hold the patterns).
pathspec=(
  ':!pnpm-lock.yaml'
  ':!infra/.terraform.lock.hcl'
  ':!.github/scripts/check-no-sensitive.sh'
  ':!.github/scripts/check-no-sensitive.test.sh'
)
status=0

# scan LABEL PATTERN [ALLOWED]
#   PATTERN: ERE searched in every tracked text file (binary files are skipped by `-I`).
#   ALLOWED: optional ERE; a match whose "file:line:match" text fits it is a placeholder, not a hit.
# `git grep` exits 1 when nothing matches and 2 or more when it breaks: only the first is fine,
# anything else must stop the guard instead of silently passing.
scan() {
  local label="$1" pattern="$2" allowed="${3:-}" hits rc=0
  hits="$(git -c core.quotepath=false grep -I -n -o -E -e "${pattern}" -- . "${pathspec[@]}")" || rc=$?
  if [ "${rc}" -gt 1 ]; then
    echo "::error::git grep failed (exit ${rc}) while looking for: ${label}"
    exit 2
  fi
  if [ -n "${allowed}" ] && [ -n "${hits}" ]; then
    rc=0
    hits="$(printf '%s\n' "${hits}" | grep -v -E -e "${allowed}")" || rc=$?
    if [ "${rc}" -gt 1 ]; then
      echo "::error::grep failed (exit ${rc}) while filtering: ${label}"
      exit 2
    fi
  fi
  if [ -n "${hits}" ]; then
    echo "::error::${label} found in tracked files (values hidden):"
    # The "  - " prefix keeps a hostile file name from being read as a workflow command.
    printf '%s\n' "${hits}" | cut -d: -f1,2 | sort -u | sed 's/^/  - /'
    status=1
  fi
}

# Rules. A new placeholder goes into the ALLOWED pattern of its rule, with a case in the self-test.
#
# E-mails are allowed only when they cannot belong to a person: example.com/.org/.net, the
# user:password part of a local connection URL (host.docker.internal), service accounts, and the
# GitHub and Anthropic no-reply addresses. `pacote@1.0` is not an e-mail: a TLD needs letters.
scan 'e-mail address' \
  '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}' \
  '(@example\.(com|org|net)|@host\.docker\.internal|@users\.noreply\.github\.com|\.iam\.gserviceaccount\.com|^[^:]+:[0-9]+:noreply@(github|anthropic)\.com)$'
scan 'billing account ID' '[0-9A-F]{6}-[0-9A-F]{6}-[0-9A-F]{6}' ':000000-000000-000000$'
scan 'organization or folder ID' '(organizations|folders)/[0-9]{6,}'
scan 'private key header' '-----BEGIN [A-Z ]*PRIVATE KEY-----'
# The brackets in private_key_i[d] keep this very line from matching itself.
scan 'service account key file' '"private_key_i[d]"'
scan 'Google OAuth client secret' 'GOCSPX-[A-Za-z0-9_-]{20,}'

if [ "${status}" -eq 0 ]; then
  echo "No sensitive data found in tracked files."
else
  # For contributors who are not used to this: the data stays in the PR history even if a later
  # commit removes it, so the owner has to know.
  echo "::error::Use a placeholder instead (user@example.com, 000000-000000-000000). If real data was already pushed, tell the owner privately: a new commit does not erase it. See CONTRIBUTING.md."
fi
exit "${status}"
