#!/usr/bin/env bash
# Self-test of check-no-sensitive.sh (spec 7.1, DP-39). It builds throw-away git repositories and
# checks that every kind of violation is caught (exit 1, the right message, the value never
# printed), that placeholders and skipped files pass, and that the guard fails closed (exit 2).
#
# Every "sensitive" value below is assembled at run time (the empty '' in the middle), so this file
# never holds a string that the guard, or GitHub secret scanning, would match. The case
# "guard-holds-no-literal-values" proves it: it runs the guard over copies of both scripts.
#
# Usage: bash .github/scripts/check-no-sensitive.test.sh
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
GUARD="${here}/check-no-sensitive.sh"
SELF="${here}/$(basename "$0")"

tmp="$(mktemp -d)"
trap 'rm -rf "${tmp}"' EXIT
export GIT_CEILING_DIRECTORIES="${tmp}" # a case directory never turns out to sit inside another repository

# Fake sensitive values, assembled at run time (see the note at the top).
v_email='jo''hn@gm''ail.com'
v_billing='0123AB''-4567CD''-89EF01'
v_org='organizations/''123456789012'
v_folder='folders/''123456789012'
v_pem='-----BEGIN RSA ''PRIVATE KEY-----'
v_keyid='"private_key_''id": "x"'
v_oauth='GOCSPX-''abcdefghijklmnopqrstu'

CASE_NAME=""
case_dir=""
out=""
passed=0

fail() { # MESSAGE: stop the whole test, showing what the guard printed
  echo "FAIL ${CASE_NAME}: $1" >&2
  echo "--- guard output ---" >&2
  cat "${out}" >&2
  exit 1
}

new_case() { # NAME: a fresh repository for one case
  CASE_NAME="$1"
  case_dir="${tmp}/$1"
  out="${tmp}/$1.out"
  mkdir -p "${case_dir}"
  git -C "${case_dir}" -c init.defaultBranch=main init -q
  git -C "${case_dir}" config core.autocrlf false
}

add_file() { # PATH CONTENT: write a tracked file in the case repository
  mkdir -p "$(dirname "${case_dir}/$1")"
  printf '%s\n' "$2" > "${case_dir}/$1"
  git -C "${case_dir}" add -- "$1"
}

run_guard() { # WANT: run the guard inside the case repository and require this exit code
  local want="$1" code=0
  (cd "${case_dir}" && bash "${GUARD}") > "${out}" 2>&1 || code=$?
  [ "${code}" = "${want}" ] || fail "expected exit ${want}, got ${code}"
}

says() { # TEXT: the guard output must contain TEXT
  grep -q -F -- "$1" "${out}" || fail "the output does not contain: $1"
}

never_says() { # TEXT: the guard output must not contain TEXT (a value that must stay hidden)
  if grep -q -F -- "$1" "${out}"; then fail "the output leaked a value"; fi
}

pass() {
  passed=$((passed + 1))
  echo "ok ${CASE_NAME}"
}

violation() { # NAME LABEL VALUE: a file holding VALUE fails with LABEL, naming the file but not the value
  new_case "$1"
  add_file sample.txt "text before ${3} text after"
  run_guard 1
  says "$2"
  says 'sample.txt:1'
  says 'CONTRIBUTING.md'
  never_says "$3"
  pass
}

# --- Every kind of violation is caught -----------------------------------------------------------
violation email 'e-mail address' "${v_email}"
violation billing-account 'billing account ID' "${v_billing}"
violation organization 'organization or folder ID' "${v_org}"
violation folder 'organization or folder ID' "${v_folder}"
violation private-key 'private key header' "${v_pem}"
violation service-account-key 'service account key file' "${v_keyid}"
violation oauth-secret 'Google OAuth client secret' "${v_oauth}"

new_case location
add_file docs/note.md "line one
line two
mail ${v_email} here"
run_guard 1
says 'docs/note.md:3'
never_says "${v_email}"
pass

new_case several-files
add_file a/first.txt "id ${v_billing}"
add_file b/second.txt "key ${v_pem}"
run_guard 1
says 'billing account ID'
says 'a/first.txt:1'
says 'private key header'
says 'b/second.txt:1'
pass

# --- Placeholders and skipped files pass ----------------------------------------------------------
new_case placeholders
add_file examples.txt "a user@example.com b ana@example.org c bo@example.net d 000000-000000-000000"
add_file accounts.txt "searud-deploy@rpg-mesa-prod.iam.gserviceaccount.com and postgres://u:p@host.docker.internal:5432/db"
add_file lookalikes.txt "pacote@1.0 react@19.3.1 postgres://searud:searud@localhost:5432/searud uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1"
add_file authors.txt "Co-Authored-By: Claude <noreply@anthropic.com> and noreply@github.com and 12345+ana@users.noreply.github.com"
run_guard 0
says 'No sensitive data'
pass

new_case skipped-files
add_file pnpm-lock.yaml "${v_email} ${v_billing}"
add_file infra/.terraform.lock.hcl "${v_oauth}"
add_file .github/scripts/check-no-sensitive.sh "${v_pem} ${v_keyid}"
add_file .github/scripts/check-no-sensitive.test.sh "${v_org}"
run_guard 0
pass

new_case skip-is-not-a-prefix
add_file .github/scripts/check-no-sensitive-extra.txt "mail ${v_email}"
run_guard 1
says '.github/scripts/check-no-sensitive-extra.txt:1'
pass

new_case guard-holds-no-literal-values
mkdir -p "${case_dir}/copy"
cp "${GUARD}" "${case_dir}/copy/guard.sh"
cp "${SELF}" "${case_dir}/copy/guard.test.sh"
git -C "${case_dir}" add -- copy
run_guard 0
pass

# --- The guard fails closed ------------------------------------------------------------------------
new_case outside-repository
rm -rf "${case_dir}/.git"
run_guard 2
says 'Not inside a git repository'
pass

new_case broken-index
add_file sample.txt "nothing to see"
printf 'not an index' > "${case_dir}/.git/index"
run_guard 2
says 'git grep failed'
pass

echo "All ${passed} cases passed."
