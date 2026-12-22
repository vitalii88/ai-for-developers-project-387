#!/bin/sh
# Runs the summary step of page-audit.yml on sample reports; the step stays in the workflow because the agent's token cannot change workflows
workflow=.github/workflows/page-audit.yml
fixtures=scripts/fixtures
tmp=$(mktemp -d) || exit 1
trap 'rm -rf "$tmp"' EXIT
# The body of the step with id summary, taken out of its YAML block
awk '/id: summary$/ { found = 1 } found && /^        run: \|$/ { body = 1; next } body && NF && !/^          / { exit } body' "$workflow" >"$tmp/step.sh"
[ -s "$tmp/step.sh" ] || { echo "$workflow has no step with id: summary" >&2; exit 1; }

status=0
# expect <case> <sample report, or none> <ok|no-data> <jq test on the summary>
expect() {
  name=$1 report=$2 want=$3 test=$4
  rm -rf "$tmp/runner"
  mkdir -p "$tmp/runner/lighthouse"
  [ "$report" = none ] || cp "$report" "$tmp/runner/lighthouse/report.json"
  : >"$tmp/output"
  if ! RUNNER_TEMP="$tmp/runner" GITHUB_OUTPUT="$tmp/output" bash -e "$tmp/step.sh" >"$tmp/log" 2>&1; then
    echo "$name: the step failed" >&2; cat "$tmp/log" >&2; status=1; return
  fi
  got=$(sed -n 's/^status=//p' "$tmp/output")
  [ "$got" = "$want" ] || { echo "$name: expected status $want, got ${got:-none}" >&2; status=1; }
  jq -e "$test" "$tmp/runner/lighthouse/summary.json" >/dev/null 2>&1 || {
    echo "$name: the summary fails $test" >&2; cat "$tmp/runner/lighthouse/summary.json" >&2; status=1
  }
}

expect "the real report has two findings" "$fixtures/lighthouse-report.json" ok \
  '[.findings[].id] == ["meta-description", "robots-txt"]'
expect "each finding carries the key the agent looks for" "$fixtures/lighthouse-report.json" ok \
  '[.findings[].key] == ["page-audit meta-description /", "page-audit robots-txt /"]'
expect "the summary names the page and the Lighthouse version" "$fixtures/lighthouse-report.json" ok \
  '.url == "https://call-booking-ziro.onrender.com/" and .lighthouse == "13.9.1"'
expect "the summary keeps the four scores and each check's title and value" "$fixtures/lighthouse-report.json" ok \
  '.scores == {"performance": 0.97, "accessibility": 1, "best-practices": 1, "seo": 0.82}
    and .findings[0] == {"key": "page-audit meta-description /", "id": "meta-description", "title": "Document does not have a meta description", "displayValue": null}
    and any(.otherFailed[]; . == {"id": "first-contentful-paint", "title": "First Contentful Paint", "score": 0.8, "displayValue": "2.1\u00a0s"})'
jq '.audits["first-contentful-paint"].score = 0' "$fixtures/lighthouse-report.json" >"$tmp/slow.json"
expect "a measurement scored 0 is still no finding" "$tmp/slow.json" ok \
  '([.findings[].id] == ["meta-description", "robots-txt"]) and ([.otherFailed[].id] | contains(["first-contentful-paint"]))'
expect "a measurement and weightless advice go apart from the findings" "$fixtures/lighthouse-report.json" ok \
  '[.otherFailed[].id] | contains(["first-contentful-paint", "unused-javascript"]) and (contains(["robots-txt"]) | not)'
expect "a page that did not load is no data" "$fixtures/lighthouse-runtime-error.json" no-data \
  '(.noData | contains("CHROME_INTERSTITIAL_ERROR")) and (has("findings") | not)'
expect "no report is no data" none no-data '.noData | contains("отчёта нет")'
printf '{"lighthouseVersion": "13.9.1", "aud' >"$tmp/broken.json"
expect "a report cut short is no data" "$tmp/broken.json" no-data '.noData | contains("отчёта нет")'
echo '{"lighthouseVersion": "13.9.1"}' >"$tmp/empty.json"
expect "a report without categories and audits is no data" "$tmp/empty.json" no-data '.noData | contains("не разобран")'
echo '{"lighthouseVersion": "13.9.1", "categories": {}, "audits": {}}' >"$tmp/hollow.json"
expect "a report with empty categories and audits is no data" "$tmp/hollow.json" no-data '.noData | contains("не разобран")'
jq '.audits |= map_values(if .score == null then . else .score = 1 end)' "$fixtures/lighthouse-report.json" >"$tmp/clean.json"
expect "a report without failures has no findings" "$tmp/clean.json" ok '.findings == [] and .otherFailed == [] and .scores.seo == 0.82'

exit $status
