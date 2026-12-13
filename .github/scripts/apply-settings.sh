#!/usr/bin/env bash
# Applies the GitHub settings the project depends on (spec 7.7, task S0-11), so that they are versioned
# and can be applied again: merge options, Dependabot and secret scanning, the Actions policy, the
# `production` Environment and the two rulesets of the default branch (.github/rulesets/*.json).
#
# Idempotent: it reads the current state, prints only what differs, changes only that and, at the end,
# reads everything again; it fails if anything still differs. Run it from any directory:
#
#   bash .github/scripts/apply-settings.sh             # show the plan, apply it, verify the result
#   bash .github/scripts/apply-settings.sh --dry-run   # show the plan; only reads from GitHub
#   bash .github/scripts/apply-settings.sh --verify    # read-only check; exit 1 when anything differs
#
# Needs bash, sed and the GitHub CLI (gh) logged in as the owner of the repository (admin rights).
# It does not need jq: every filter below runs inside `gh api --jq`.
# Exit codes: 0 = done (with --verify: nothing differs), 1 = failure or differences, 2 = bad usage.
# Environment: REPO (default euvhmac/searud), SKIP_CHECK_PROBE=1 (skip the required-check-name probe).
#
# The rulesets are where a mistake locks everybody out, because main-integrity has no bypass: the check
# names in .github/rulesets/main-integrity.json must be the names of the jobs (spec 7.8, item 7), and
# the script refuses to apply them if those checks were never reported on a recent pull request. If a
# bad ruleset ever blocks every merge, the owner sets its "Enforcement status" to Disabled in
# Settings > Rules > Rulesets, merges the fix and runs this script again.
set -Eeuo pipefail
# Git Bash (MSYS) rewrites arguments that look like POSIX paths before it starts gh.exe; the jq programs
# and the ruleset JSON below must reach gh untouched.
export MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*'

REPO="${REPO:-euvhmac/searud}"
API_VERSION="2022-11-28" # pinned: a newer default version of the REST API must not change what this does
ENV_NAME="production"
DEPLOY_BRANCH="main"
# Third-party actions the workflows may use (spec 7.7). GitHub's own (actions/* and github/*) are allowed
# separately. To allow one more: add it here, merge the change and run this script again.
ALLOWED_ACTIONS=(
  'google-github-actions/auth@*'
  'hashicorp/setup-terraform@*'
  'pnpm/action-setup@*'
)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RULESETS_DIR="${SCRIPT_DIR}/../rulesets"

MODE="apply"  # apply | dry-run | verify
WRITE=0       # 1 = change what differs; 0 = only report it
QUIET=0       # 1 = print only what differs (the verification pass)
DRIFT=0       # how many settings differ in the current pass
NEEDS=0       # 1 when the setting reported last differs
STEP="start"  # what is running, for the error message
OWNER_LOGIN=""
OWNER_ID=""
RS_NAME=()    # name and JSON (one line, owner id filled in) of each .github/rulesets/*.json
RS_BODY=()

# jq programs for the rulesets, run by `gh api --jq` on the ruleset as GitHub stores it. The wanted
# ruleset (the JSON file) is spliced in as a literal and bound to $want: JSON is valid jq. Only the
# fields we send are compared, because GitHub fills in defaults for the others.
JQ_DEFS="$(
  cat <<'JQ'
def norm: if type == "array" then (map(if type == "object" and has("context") then .context else . end) | sort) else . end;
def actors: [(.bypass_actors // [])[] | "\(.actor_type):\(.actor_id):\(.bypass_mode // "always")"] | sort;
def rtypes: [.rules[].type] | sort;
JQ
)"
JQ_DRIFT="$(
  cat <<'JQ'
. as $have
| (
    (if $have.name != $want.name then "name: \($have.name), want \($want.name)" else empty end),
    (if $have.target != $want.target then "target: \($have.target), want \($want.target)" else empty end),
    (if $have.enforcement != $want.enforcement then "enforcement: \($have.enforcement), want \($want.enforcement)" else empty end),
    (if (($have.conditions.ref_name.include // []) | sort) != (($want.conditions.ref_name.include // []) | sort) then "branches (include) differ" else empty end),
    (if (($have.conditions.ref_name.exclude // []) | sort) != (($want.conditions.ref_name.exclude // []) | sort) then "branches (exclude) differ" else empty end),
    (if ($have | actors) != ($want | actors) then "bypass actors: [\($have | actors | join(", "))], want [\($want | actors | join(", "))]" else empty end),
    (if ($have | rtypes) != ($want | rtypes) then "rules: [\($have | rtypes | join(", "))], want [\($want | rtypes | join(", "))]" else empty end),
    ($want.rules[] | select(.parameters != null) as $w
      | ([$have.rules[] | select(.type == $w.type)] | first // {}) as $h
      | $w.parameters | to_entries[]
      | select((($h.parameters // {})[.key] | norm) != (.value | norm))
      | "\($w.type) \(.key): \((($h.parameters // {})[.key] | norm) | tojson), want \(.value | norm | tojson)"),
    ((($want.bypass_actors // []) | if length == 0 then "never" else (.[0].bypass_mode // "always") end) as $mode
      | ({"never": ["never"], "always": ["always"], "exempt": ["exempt"], "pull_request": ["pull_requests_only", "pull_request"]}[$mode]) as $ok
      | if ($ok | index($have.current_user_can_bypass)) == null then "bypass of the user running this script: \($have.current_user_can_bypass), want \($ok[0])" else empty end)
  )
JQ
)"

usage() {
  cat <<'EOF'
Usage: bash .github/scripts/apply-settings.sh [--dry-run | --verify]

  (no option)  show what differs, apply it, then verify the result
  --dry-run    show what differs; only reads from GitHub
  --verify     read-only check; exit 1 when anything differs
  -h, --help   this text

Environment: REPO (default euvhmac/searud), SKIP_CHECK_PROBE=1 (skip the required-check-name probe).
EOF
}

say() { printf '%s\n' "$*"; }
warn() { printf 'WARNING: %s\n' "$*" >&2; }
die() {
  printf 'ERROR: %s\n' "$*" >&2
  exit 1
}

# Only the main shell reports: a failing $(...) is reported once, by the shell that ran it.
on_err() {
  local status=$?
  if [ "${BASHPID:-$$}" = "$$" ]; then
    printf 'ERROR: step "%s" failed (exit status %s). See the message above.\n' "${STEP}" "${status}" >&2
  fi
}

# gh api with the pinned API version.
ghx() { gh api -H "X-GitHub-Api-Version: ${API_VERSION}" "$@"; }

# HTTP status code of a GET (gh exits non-zero on 4xx, but still prints the status line with -i).
http_status() {
  local out
  out="$(ghx -i "$1" 2>/dev/null || true)"
  printf '%s\n' "${out}" | tr -d '\r' | sed -n '1s/^HTTP\/[0-9.]* \([0-9][0-9][0-9]\).*/\1/p'
}

# kv_get TEXT KEY: the value of the first "KEY=value" line of TEXT (empty when there is none).
kv_get() {
  local line
  while IFS= read -r line; do
    if [ "${line%%=*}" = "$2" ]; then
      printf '%s' "${line#*=}"
      return 0
    fi
  done <<<"$1"
  return 0
}

# has_line TEXT LINE: succeeds when LINE is one of the lines of TEXT.
has_line() { [[ $'\n'"$1"$'\n' == *$'\n'"$2"$'\n'* ]]; }

# lines_diff HAVE WANT: "- line" for what exists and is not wanted, "+ line" for what is wanted and missing.
lines_diff() {
  local have_sorted want_sorted
  have_sorted="$(printf '%s\n' "$1" | sed '/^$/d' | LC_ALL=C sort -u)"
  want_sorted="$(printf '%s\n' "$2" | sed '/^$/d' | LC_ALL=C sort -u)"
  LC_ALL=C comm -23 <(printf '%s\n' "${have_sorted}") <(printf '%s\n' "${want_sorted}") | sed '/^$/d; s/^/      - /'
  LC_ALL=C comm -13 <(printf '%s\n' "${have_sorted}") <(printf '%s\n' "${want_sorted}") | sed '/^$/d; s/^/      + /'
}

# report TITLE DETAIL: prints one setting; DETAIL is empty when it already is as wanted.
# [apply] = about to be changed, [change] = would be changed (dry run), [differs] = still differs.
report() {
  local tag
  if [ -z "$2" ]; then
    NEEDS=0
    if [ "${QUIET}" != 1 ]; then printf '  %-10s%s\n' '[ok]' "$1"; fi
    return 0
  fi
  NEEDS=1
  DRIFT=$((DRIFT + 1))
  if [ "${WRITE}" = 1 ]; then
    tag='[apply]'
  elif [ "${MODE}" = dry-run ]; then
    tag='[change]'
  else
    tag='[differs]'
  fi
  printf '  %-10s%s\n%s\n' "${tag}" "$1" "$2"
}

# should_write: the setting reported last differs and this pass is allowed to change it.
should_write() { [ "${NEEDS}" = 1 ] && [ "${WRITE}" = 1 ]; }

# ---------------------------------------------------------------------------------------------
# Preflight (read-only): gh, rights, the ruleset files and the names of the required checks.
# ---------------------------------------------------------------------------------------------
load_rulesets() {
  local file body name
  local files=()
  shopt -s nullglob
  files=("${RULESETS_DIR}"/*.json)
  shopt -u nullglob
  [ "${#files[@]}" -gt 0 ] || die "no ruleset files in ${RULESETS_DIR}"
  for file in "${files[@]}"; do
    body="$(<"${file}")"
    # The owner marker is a whole JSON string in the file; GitHub wants the numeric user id there.
    body="${body//\"__OWNER_USER_ID__\"/${OWNER_ID}}"
    [[ "${body}" != *__OWNER_USER_ID__* ]] || die "${file##*/}: __OWNER_USER_ID__ must stand alone as a JSON string"
    body="$(printf '%s' "${body}" | tr '\r\n' '  ')"
    # JSON is valid jq: this also proves the file parses, and reads its name.
    name="$(ghx "repos/${REPO}" --jq "(${body}).name")" || die "${file##*/} is not valid JSON"
    [[ "${name}" =~ ^[A-Za-z0-9._-]+$ ]] || die "${file##*/}: the ruleset name must use only letters, digits, . _ -"
    RS_NAME+=("${name}")
    RS_BODY+=("${body}")
  done
}

# Required checks that never report would block every merge (main-integrity has no bypass): make sure
# each one was reported on one of the last 20 pull requests.
probe_check_names() {
  STEP="required check names"
  local i required="" shas sha names seen="" ctx missing=""
  if [ "${SKIP_CHECK_PROBE:-0}" = 1 ]; then
    warn "SKIP_CHECK_PROBE=1: not checking that the required checks exist"
    return 0
  fi
  for i in "${!RS_BODY[@]}"; do
    required+="$(ghx "repos/${REPO}" --jq "(${RS_BODY[$i]}).rules[]? | select(.type == \"required_status_checks\") | .parameters.required_status_checks[].context")"$'\n'
  done
  shas="$(ghx "repos/${REPO}/pulls?state=all&per_page=20" --jq '.[].head.sha')"
  while IFS= read -r sha; do
    [ -n "${sha}" ] || continue
    names="$(ghx "repos/${REPO}/commits/${sha}/check-runs?per_page=100" --jq '.check_runs[].name' 2>/dev/null)" || names=""
    seen+="${names}"$'\n'
  done <<<"${shas}"
  while IFS= read -r ctx; do
    [ -n "${ctx}" ] || continue
    has_line "${seen}" "${ctx}" || missing+="${missing:+, }'${ctx}'"
  done <<<"${required}"
  if [ -n "${missing}" ]; then
    die "required check(s) not reported on any of the last 20 pull requests: ${missing}. A check is named after its job (spec 7.8): fix the names in .github/rulesets/*.json, or open a pull request first so the checks run once. SKIP_CHECK_PROBE=1 skips this probe."
  fi
  printf '  %-10s%s\n' '[ok]' "every required check was reported on a recent pull request"
}

preflight() {
  STEP="preflight"
  local who info
  command -v gh >/dev/null 2>&1 || die "GitHub CLI (gh) not found: install it and run 'gh auth login'"
  who="$(ghx user --jq .login)" || die "gh is not logged in (or has no network): run 'gh auth login'"
  info="$(ghx "repos/${REPO}" --jq '"admin=\(.permissions.admin)", "private=\(.private)", "owner=\(.owner.login)", "owner_type=\(.owner.type)"')"
  [ "$(kv_get "${info}" admin)" = true ] || die "${who} has no admin rights on ${REPO}"
  [ "$(kv_get "${info}" owner_type)" = User ] || die "${REPO} belongs to an organization; main-review.json names the owner as a *user* bypass actor and needs adapting first"
  if [ "$(kv_get "${info}" private)" = true ]; then
    warn "${REPO} is private: the allow-list of Actions only applies to public repositories"
  fi
  OWNER_LOGIN="$(kv_get "${info}" owner)"
  OWNER_ID="$(ghx "users/${OWNER_LOGIN}" --jq .id)"
  [[ "${OWNER_ID}" =~ ^[0-9]+$ ]] || die "could not read the numeric id of ${OWNER_LOGIN}"
  say "Logged in as ${who}; admin on ${REPO}; owner is ${OWNER_LOGIN}."
  load_rulesets
  say "Rulesets read from .github/rulesets: ${RS_NAME[*]}"
}

# ---------------------------------------------------------------------------------------------
# Settings, in the order of spec 7.7. Each one: read, report what differs, change it when allowed.
# ---------------------------------------------------------------------------------------------

# 1) Merge: squash only; the PR title and body become the commit. Secret scanning and push protection.
ensure_repo_settings() {
  STEP="merge options and secret scanning"
  local have want
  have="$(ghx "repos/${REPO}" --jq '
    "allow_squash_merge=\(.allow_squash_merge)",
    "allow_merge_commit=\(.allow_merge_commit)",
    "allow_rebase_merge=\(.allow_rebase_merge)",
    "delete_branch_on_merge=\(.delete_branch_on_merge)",
    "has_wiki=\(.has_wiki)",
    "has_projects=\(.has_projects)",
    "squash_merge_commit_title=\(.squash_merge_commit_title)",
    "squash_merge_commit_message=\(.squash_merge_commit_message)",
    "secret_scanning=\(.security_and_analysis.secret_scanning.status)",
    "secret_scanning_push_protection=\(.security_and_analysis.secret_scanning_push_protection.status)"')"
  want='allow_squash_merge=true
allow_merge_commit=false
allow_rebase_merge=false
delete_branch_on_merge=true
has_wiki=false
has_projects=false
squash_merge_commit_title=PR_TITLE
squash_merge_commit_message=PR_BODY
secret_scanning=enabled
secret_scanning_push_protection=enabled'
  report "Repository: squash-only merge, secret scanning, push protection" "$(lines_diff "${have}" "${want}")"
  if should_write; then
    ghx -X PATCH "repos/${REPO}" \
      -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false \
      -F delete_branch_on_merge=true -F has_wiki=false -F has_projects=false \
      -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=PR_BODY \
      -f 'security_and_analysis[secret_scanning][status]=enabled' \
      -f 'security_and_analysis[secret_scanning_push_protection][status]=enabled' \
      --silent
  fi
}

# 2) Dependabot alerts and security updates; private vulnerability reporting.
ensure_security_features() {
  STEP="Dependabot and vulnerability reporting"
  local code alerts fixes reporting have want
  code="$(http_status "repos/${REPO}/vulnerability-alerts")"
  case "${code}" in
    204) alerts=enabled ;;
    404) alerts=disabled ;;
    *) die "reading Dependabot alerts: unexpected HTTP status '${code}'" ;;
  esac
  fixes="$(ghx "repos/${REPO}/automated-security-fixes" --jq 'if .enabled then "enabled" else "disabled" end')"
  reporting="$(ghx "repos/${REPO}/private-vulnerability-reporting" --jq 'if .enabled then "enabled" else "disabled" end')"
  have="dependabot_alerts=${alerts}
dependabot_security_updates=${fixes}
private_vulnerability_reporting=${reporting}"
  want='dependabot_alerts=enabled
dependabot_security_updates=enabled
private_vulnerability_reporting=enabled'
  report "Dependabot alerts and security updates, private vulnerability reporting" "$(lines_diff "${have}" "${want}")"
  if should_write; then
    [ "${alerts}" = enabled ] || ghx -X PUT "repos/${REPO}/vulnerability-alerts" --silent
    [ "${fixes}" = enabled ] || ghx -X PUT "repos/${REPO}/automated-security-fixes" --silent
    [ "${reporting}" = enabled ] || ghx -X PUT "repos/${REPO}/private-vulnerability-reporting" --silent
  fi
}

# 3) Code scanning comes from codeql.yml (advanced setup): the default setup must be off or the
# workflow fails. Only changed when it is on: GitHub documents no result for "off" on "off".
ensure_code_scanning() {
  STEP="code scanning default setup"
  local state i
  state="$(ghx "repos/${REPO}/code-scanning/default-setup" --jq .state)"
  report "Code scanning: default setup off (CodeQL runs from codeql.yml)" \
    "$(lines_diff "code_scanning_default_setup=${state}" "code_scanning_default_setup=not-configured")"
  if should_write; then
    ghx -X PATCH "repos/${REPO}/code-scanning/default-setup" -f state=not-configured --silent
    for i in 1 2 3 4 5 6 7 8 9 10; do
      state="$(ghx "repos/${REPO}/code-scanning/default-setup" --jq .state)"
      if [ "${state}" = not-configured ]; then break; fi
      sleep 3
    done
  fi
}

# 4) Actions: SHA pinning required, allow-list, read-only token, approval of fork PRs.
ensure_actions_policy() {
  STEP="Actions policy"
  local have want allowed selected_have selected_want pattern
  local patterns=()

  have="$(ghx "repos/${REPO}/actions/permissions" --jq '"enabled=\(.enabled)", "allowed_actions=\(.allowed_actions)", "sha_pinning_required=\(.sha_pinning_required)"')"
  want='enabled=true
allowed_actions=selected
sha_pinning_required=true'
  allowed="$(kv_get "${have}" allowed_actions)"
  report "Actions: only the allow-list, pinned by full commit SHA" "$(lines_diff "${have}" "${want}")"
  if should_write; then
    ghx -X PUT "repos/${REPO}/actions/permissions" -F enabled=true -f allowed_actions=selected -F sha_pinning_required=true --silent
    allowed=selected
  fi

  # The allow-list only exists (and is only readable) while the policy is "selected".
  selected_want="github_owned_allowed=true
verified_allowed=false"
  for pattern in "${ALLOWED_ACTIONS[@]}"; do
    selected_want+=$'\n'"pattern=${pattern}"
    patterns+=(-f "patterns_allowed[]=${pattern}")
  done
  selected_have=""
  if [ "${allowed}" = selected ]; then
    selected_have="$(ghx "repos/${REPO}/actions/permissions/selected-actions" --jq '"github_owned_allowed=\(.github_owned_allowed)", "verified_allowed=\(.verified_allowed)", ((.patterns_allowed // [])[] | "pattern=\(.)")')"
  fi
  report "Actions: allow-list (GitHub's own actions and ${#ALLOWED_ACTIONS[@]} others)" "$(lines_diff "${selected_have}" "${selected_want}")"
  if should_write; then
    ghx -X PUT "repos/${REPO}/actions/permissions/selected-actions" \
      -F github_owned_allowed=true -F verified_allowed=false "${patterns[@]}" --silent
  fi

  have="$(ghx "repos/${REPO}/actions/permissions/workflow" --jq '"default_workflow_permissions=\(.default_workflow_permissions)", "can_approve_pull_request_reviews=\(.can_approve_pull_request_reviews)"')"
  want='default_workflow_permissions=read
can_approve_pull_request_reviews=false'
  report "Actions: read-only token by default" "$(lines_diff "${have}" "${want}")"
  if should_write; then
    ghx -X PUT "repos/${REPO}/actions/permissions/workflow" -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false --silent
  fi

  have="approval_policy=$(ghx "repos/${REPO}/actions/permissions/fork-pr-contributor-approval" --jq .approval_policy)"
  report "Actions: fork PRs of new contributors wait for approval" "$(lines_diff "${have}" "approval_policy=first_time_contributors")"
  if should_write; then
    ghx -X PUT "repos/${REPO}/actions/permissions/fork-pr-contributor-approval" -f approval_policy=first_time_contributors --silent
  fi
}

# 5) Environment `production`: only the main branch may deploy.
ensure_environment() {
  STEP="environment ${ENV_NAME}"
  local code have="" want detail line note="" body
  want="deployment_branch_policy.protected_branches=false
deployment_branch_policy.custom_branch_policies=true
branch_policy=branch:${DEPLOY_BRANCH}"
  code="$(http_status "repos/${REPO}/environments/${ENV_NAME}")"
  case "${code}" in
    200)
      have="$(ghx "repos/${REPO}/environments/${ENV_NAME}" --jq '"deployment_branch_policy.protected_branches=\(.deployment_branch_policy.protected_branches)", "deployment_branch_policy.custom_branch_policies=\(.deployment_branch_policy.custom_branch_policies)"')"
      # The branch policies only exist (and can only be listed) while custom branch policies are on.
      if has_line "${have}" "deployment_branch_policy.custom_branch_policies=true"; then
        have+=$'\n'"$(ghx "repos/${REPO}/environments/${ENV_NAME}/deployment-branch-policies?per_page=100" --jq '.branch_policies[] | "branch_policy=\(.type):\(.name)"')"
      fi
      ;;
    404) ;; # not created yet: everything below is "missing"
    *) die "reading environment ${ENV_NAME}: unexpected HTTP status '${code}'" ;;
  esac
  detail="$(lines_diff "${have}" "${want}")"
  while IFS= read -r line; do
    case "${line}" in
      "branch_policy=branch:${DEPLOY_BRANCH}") ;;
      branch_policy=*) note="      note: this script never deletes a branch policy; remove the extra one in Settings > Environments > ${ENV_NAME}" ;;
    esac
  done <<<"${have}"
  if [ -n "${detail}" ] && [ -n "${note}" ]; then detail+=$'\n'"${note}"; fi
  report "Environment ${ENV_NAME}: only ${DEPLOY_BRANCH} may deploy" "${detail}"
  if should_write; then
    if [ "${code}" = 200 ]; then
      # PUT replaces the protection rules of the environment: send the existing ones back unchanged.
      body="$(ghx "repos/${REPO}/environments/${ENV_NAME}" --jq '{
        wait_timer: ([.protection_rules[]? | select(.type == "wait_timer") | .wait_timer] | first // 0),
        prevent_self_review: ([.protection_rules[]? | select(.type == "required_reviewers") | .prevent_self_review] | first // false),
        reviewers: [.protection_rules[]? | select(.type == "required_reviewers") | .reviewers[] | {type: .type, id: .reviewer.id}],
        deployment_branch_policy: {protected_branches: false, custom_branch_policies: true}}')"
    else
      body='{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}'
    fi
    printf '%s' "${body}" | ghx -X PUT "repos/${REPO}/environments/${ENV_NAME}" -H 'Content-Type: application/json' --input - --silent
    if ! has_line "${have}" "branch_policy=branch:${DEPLOY_BRANCH}"; then
      ghx -X POST "repos/${REPO}/environments/${ENV_NAME}/deployment-branch-policies" -f "name=${DEPLOY_BRANCH}" -f type=branch --silent
    fi
  fi
}

# 6) Rulesets from .github/rulesets/*.json, created or replaced by name.
ensure_rulesets() {
  local i name body ids id detail
  for i in "${!RS_NAME[@]}"; do
    name="${RS_NAME[$i]}"
    body="${RS_BODY[$i]}"
    STEP="ruleset ${name}"
    id=""
    ids="$(ghx "repos/${REPO}/rulesets" --paginate --jq ".[] | select(.name == \"${name}\") | .id")"
    if [ -z "${ids}" ]; then
      detail="      + does not exist yet: it will be created"
    else
      [[ "${ids}" != *$'\n'* ]] || die "more than one ruleset is named ${name}: delete the duplicates in Settings > Rules > Rulesets"
      id="${ids}"
      detail="$(ghx "repos/${REPO}/rulesets/${id}" --jq "${JQ_DEFS} ${body} as \$want | ${JQ_DRIFT}" | sed 's/^/      ! /')"
    fi
    report "Ruleset ${name}" "${detail}"
    if should_write; then
      if [ -z "${id}" ]; then
        id="$(printf '%s' "${body}" | ghx -X POST "repos/${REPO}/rulesets" -H 'Content-Type: application/json' --input - --jq .id)"
        say "            created (id ${id})"
      else
        printf '%s' "${body}" | ghx -X PUT "repos/${REPO}/rulesets/${id}" -H 'Content-Type: application/json' --input - --silent
        say "            updated (id ${id})"
      fi
    fi
  done
}

run_sections() {
  ensure_repo_settings
  ensure_security_features
  ensure_code_scanning
  ensure_actions_policy
  ensure_environment
  ensure_rulesets
}

main() {
  case "${1:-}" in
    "") MODE=apply ;;
    --dry-run) MODE=dry-run ;;
    --verify) MODE=verify ;;
    -h | --help)
      usage
      return 0
      ;;
    *)
      usage >&2
      exit 2
      ;;
  esac
  if [ "$#" -gt 1 ]; then
    usage >&2
    exit 2
  fi

  [[ "${REPO}" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]] || die "REPO must look like owner/name, got '${REPO}'"
  trap on_err ERR
  preflight
  probe_check_names
  say ""
  say "Settings of ${REPO} (${MODE}):"
  if [ "${MODE}" = apply ]; then WRITE=1; fi
  run_sections

  case "${MODE}" in
    dry-run)
      say ""
      say "Dry run: ${DRIFT} setting(s) would change. Nothing was written."
      ;;
    verify)
      say ""
      if [ "${DRIFT}" -ne 0 ]; then die "${DRIFT} setting(s) differ from the wanted state"; fi
      say "Verified: every setting is as wanted."
      ;;
    apply)
      local changed="${DRIFT}"
      say ""
      say "Verifying what was applied..."
      WRITE=0
      QUIET=1
      DRIFT=0
      run_sections
      if [ "${DRIFT}" -ne 0 ]; then die "${DRIFT} setting(s) still differ after applying (listed above)"; fi
      say "Done: ${changed} setting(s) changed, everything verified."
      ;;
  esac
}

# Sourcing the file (for tests) only defines the functions.
if [ "${BASH_SOURCE[0]}" = "${0}" ]; then
  main "$@"
fi
