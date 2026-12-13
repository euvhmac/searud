#!/usr/bin/env bash
# Live-session lock of the deploy (spec 7.4 and 7.5, DP-25, ADR 0006). It asks the running service
# whether a game session is in progress and blocks the deploy when one is, or when anything is in doubt.
#
# It FAILS CLOSED: the only ways to exit 0 are an HTTP 200 whose body is exactly the "nobody is live"
# shape (a JSON object whose `live` is an empty array) and the two exceptions below. A network error,
# a timeout, any other HTTP status, a body of an unexpected shape, a missing token or a missing tool
# all exit 1.
#
# The contract (apps/server/src/internal/live-sessions.ts, spec 2.8):
#   GET <service url>/internal/live-sessions
#   Authorization: Bearer <Google ID token of the deploy service account, audience = PUBLIC_URL>
#   200 {"live": []}                   nothing is live: the deploy may go on
#   200 {"live": [{"id": "..."}]}      a game session is in progress: the deploy must wait
#   401  bad token (also, rarely, Google rotated its signing keys a moment ago: run it again)
#   403  a valid token of another identity (or one without the `email` claim)
#   503  the service has no DEPLOY_SA_EMAIL        5xx  transient: the keys of Google could not be fetched
#
# Exceptions (exit 0 without asking the service):
#   - the service still runs the placeholder image: first deploy, the route does not exist yet (S0-18);
#   - SKIP_LIVE_CHECK=true: the `skip_live_check` input of the workflow, for emergencies only.
#
# Required environment: PROJECT_ID, REGION, SERVICE, ID_TOKEN.
# Optional environment: SKIP_LIVE_CHECK (default false) and the knobs of curl:
#   LIVE_GATE_MAX_TIME   seconds each attempt may take (default 90)
#   LIVE_GATE_RETRIES    how many times curl retries a transient failure (default 6)
#   LIVE_GATE_RETRY_DELAY  seconds between retries (default 10; 0 would make curl back off exponentially)
# Needs bash, curl, jq and gcloud on the PATH (the ubuntu-24.04 runner has all of them).
set -euo pipefail

: "${PROJECT_ID:?PROJECT_ID is not set}"
: "${REGION:?REGION is not set}"
: "${SERVICE:?SERVICE is not set}"
: "${ID_TOKEN:?ID_TOKEN is not set: the auth step did not produce an ID token}"
# The token is a credential for a few minutes: keep it out of the logs, whatever happens next.
echo "::add-mask::${ID_TOKEN}"

for tool in curl jq gcloud; do
  if ! command -v "${tool}" > /dev/null 2>&1; then
    echo "::error::${tool} is not available on this runner. Blocking the deploy (fail closed)."
    exit 1
  fi
done

# The image of the service template: the placeholder until the first real deploy.
if ! image="$(gcloud run services describe "${SERVICE}" --project "${PROJECT_ID}" --region "${REGION}" \
  --format='value(spec.template.spec.containers[0].image)')"; then
  echo "::error::Could not read the service ${SERVICE} with gcloud. Blocking the deploy (fail closed)."
  exit 1
fi
case "${image}" in
  us-docker.pkg.dev/cloudrun/container/hello*)
    echo "::notice::First deploy (the service still runs the placeholder image): live-session lock skipped."
    exit 0
    ;;
esac

if [ "${SKIP_LIVE_CHECK:-false}" = "true" ]; then
  echo "::warning::Live-session lock skipped by the skip_live_check input."
  exit 0
fi

# The run.app URL, not the custom domain: /internal/* is answered on any host (spec 2.7).
if ! url="$(gcloud run services describe "${SERVICE}" --project "${PROJECT_ID}" --region "${REGION}" \
  --format='value(status.url)')" || [ -z "${url}" ]; then
  echo "::error::Could not read the URL of the service ${SERVICE}. Blocking the deploy (fail closed)."
  exit 1
fi

# The body goes to a file and only the status to stdout. curl retries 408, 429, 500, 502, 503 and 504
# and, with --output, discards what a failed attempt had written, so the file only ever holds the last
# answer; the last three characters of stdout are the status of that last attempt.
body_file="$(mktemp)"
trap 'rm -f "${body_file}"' EXIT
curl_exit=0
status="$(curl --silent --show-error --max-time "${LIVE_GATE_MAX_TIME:-90}" \
  --retry "${LIVE_GATE_RETRIES:-6}" --retry-delay "${LIVE_GATE_RETRY_DELAY:-10}" --retry-connrefused \
  --header "Authorization: Bearer ${ID_TOKEN}" \
  --output "${body_file}" --write-out '%{http_code}' \
  "${url}/internal/live-sessions")" || curl_exit=$?
status="${status: -3}"

if [ "${curl_exit}" != "0" ] || [ "${status}" != "200" ]; then
  echo "::error::GET /internal/live-sessions did not answer 200 (HTTP ${status:-none}, curl exit ${curl_exit}). Blocking the deploy (fail closed)."
  case "${status}" in
    401) echo "  The service rejected the ID token. Usual causes: the PUBLIC_URL variable differs from the PUBLIC_URL of the service (it must be the bare origin, without a trailing slash), or Google rotated its signing keys a moment ago (then run the workflow again). See docs/runbooks/deploy.md." ;;
    403) echo "  The token is valid, but its identity is not the one the service accepts. Check the DEPLOY_SA_EMAIL variable and that the auth step has id_token_include_email: true. See docs/runbooks/deploy.md." ;;
    404) echo "  The service has no such route: it runs an image older than the lock. After a failed first deploy, run the workflow again with skip_live_check. See docs/runbooks/deploy.md." ;;
    503) echo "  The instance is unavailable, or the service has no DEPLOY_SA_EMAIL variable (it answers 503 then). Run the workflow again. See docs/runbooks/deploy.md." ;;
    5??) echo "  The service failed (the keys of Google may be unreachable). Run the workflow again. See docs/runbooks/deploy.md." ;;
    *) echo "  The service did not answer; it may be starting (a cold start with Direct VPC takes a minute or more). Run the workflow again. See docs/runbooks/deploy.md." ;;
  esac
  if [ -s "${body_file}" ]; then
    # One printable, indented line: whatever the answer holds, it cannot pass as a workflow command.
    printf '  response: %s\n' "$(head -c 300 "${body_file}" | tr -c '[:print:]' ' ')"
  fi
  exit 1
fi

# `live` has to be an array: {} or {"live": null} would count as 0 for jq's `length` and must not pass.
if ! count="$(jq -e 'if type == "object" and (.live | type) == "array" then (.live | length) else error("unexpected shape") end' \
  "${body_file}" 2> /dev/null)"; then
  echo "::error::Unexpected answer from /internal/live-sessions (expected a JSON object with a \"live\" array). Blocking the deploy (fail closed)."
  exit 1
fi

case "${count}" in
  0)
    echo "No live sessions: the deploy may proceed."
    ;;
  '' | *[!0-9]*)
    echo "::error::Unexpected answer from /internal/live-sessions. Blocking the deploy (fail closed)."
    exit 1
    ;;
  *)
    echo "::error::${count} live session(s) in progress. Deploy blocked: re-run this workflow after the session ends."
    exit 1
    ;;
esac
