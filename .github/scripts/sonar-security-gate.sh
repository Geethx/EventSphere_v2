#!/usr/bin/env bash
# Policy section 3.1 security gate (IS4660 Group 13, Policy 2.1 owner: Kumara Y.M.I.U.S.)
#
# Fails the build when SonarQube Cloud reports any open BLOCKER or HIGH (legacy:
# BLOCKER/CRITICAL) security issue for this branch or pull request.
# Needed because custom quality gates are not available on the SonarQube Cloud Free plan.
#
# Inputs (environment): SONAR_TOKEN, SONAR_HOST_URL, SONAR_PROJECT_KEY,
#                       PR_NUMBER (optional), BRANCH_NAME (optional)
set -euo pipefail

: "${SONAR_TOKEN:?SONAR_TOKEN secret is not set}"
: "${SONAR_HOST_URL:?SONAR_HOST_URL secret is not set}"
: "${SONAR_PROJECT_KEY:?SONAR_PROJECT_KEY is not set}"

if [[ -n "${PR_NUMBER:-}" ]]; then
  scope="pullRequest=${PR_NUMBER}"
else
  scope="branch=${BRANCH_NAME:-main}"
fi

url="${SONAR_HOST_URL%/}/api/issues/search?componentKeys=${SONAR_PROJECT_KEY}&${scope}"
url+="&impactSoftwareQualities=SECURITY&impactSeverities=BLOCKER,HIGH"
url+="&issueStatuses=OPEN,CONFIRMED&ps=100"

resp="$(curl -sSf -u "${SONAR_TOKEN}:" "$url")"
total="$(jq -r '.total' <<<"$resp")"

{
  echo "## Policy 3.1 security gate (${SONAR_PROJECT_KEY}, ${scope})"
  echo
  echo "Open BLOCKER/HIGH security issues: **${total}**"
  echo
  if [[ "$total" -gt 0 ]]; then
    echo "| Rule | Severity | File:line | Message |"
    echo "|---|---|---|---|"
    jq -r '.issues[] | "| \(.rule) | \([.impacts[]? | select(.softwareQuality=="SECURITY") | .severity] | join(",")) | \(.component | split(":")[1:] | join(":")):\(.line // "-") | \(.message | gsub("\\|"; "/")) |"' <<<"$resp"
  fi
} >> "${GITHUB_STEP_SUMMARY:-/dev/stdout}"

if [[ "$total" -gt 0 ]]; then
  echo "::error::${total} open BLOCKER/HIGH security issue(s) in SonarQube Cloud. Build fails under Policy section 3.1."
  exit 1
fi
echo "No open BLOCKER/HIGH security issues."
