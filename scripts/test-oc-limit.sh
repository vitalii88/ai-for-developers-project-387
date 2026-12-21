#!/bin/sh
# Runs the counting step of opencode.yml on sample histories; the step stays in the workflow because the agent's token cannot change workflows
workflow=.github/workflows/opencode.yml
tmp=$(mktemp -d) || exit 1
trap 'rm -rf "$tmp"' EXIT
# The body of the step with id count, taken out of its YAML block
awk '/id: count$/ { found = 1 } found && /^        run: \|$/ { body = 1; next } body && NF && !/^          / { exit } body' "$workflow" >"$tmp/step.sh"
[ -s "$tmp/step.sh" ] || { echo "$workflow has no step with id: count" >&2; exit 1; }
# gh answers with the sample, or fails when there is none
mkdir "$tmp/bin"
printf '#!/bin/sh\nexec cat "%s/runs.json"\n' "$tmp" >"$tmp/bin/gh"
chmod +x "$tmp/bin/gh"

status=0
# expect <admitted|refused|error> <case> <own run number> <own attempt> <history: title conclusion number attempt, comma between runs> [no PR]
expect() {
  want=$1 name=$2 number=$3 attempt=$4 history=$5 pr_url=${6-https://example.com/pulls/7}
  rm -f "$tmp/runs.json"
  : >"$tmp/output"
  # Two pages, as gh --paginate --slurp prints them; run ids are 1000 + the run number
  [ "$history" = fail ] || echo "$history" | jq -R '[split(", ")[] | split(" ") | {display_title: .[0], conclusion: (if .[1] == "null" then null else .[1] end), run_number: (.[2] | tonumber), run_attempt: (.[3] | tonumber), id: (1000 + (.[2] | tonumber))}] | [{workflow_runs: .[:2]}, {workflow_runs: .[2:]}]' >"$tmp/runs.json"
  if PATH="$tmp/bin:$PATH" GITHUB_REPOSITORY=o/r GITHUB_RUN_ID=$((1000 + number)) GITHUB_RUN_NUMBER=$number GITHUB_RUN_ATTEMPT=$attempt GITHUB_OUTPUT="$tmp/output" NUMBER=7 PR_URL=$pr_url bash -e "$tmp/step.sh" >"$tmp/log" 2>&1; then
    if grep -qx "admitted=$attempt" "$tmp/output"; then got=admitted; else got=refused; fi
  else
    got=error
  fi
  [ "$got" = "$want" ] || { echo "$name: expected $want, got $got" >&2; cat "$tmp/log" >&2; status=1; }
}

expect admitted "the third command" 12 1 "#7 null 12 1, #7 success 11 1, #7 success 10 1"
expect refused "the fourth command" 13 1 "#7 null 13 1, #7 success 12 1, #7 success 11 1, #7 success 10 1"
expect admitted "ordinary comments and strangers are skipped runs" 14 1 "#7 null 14 1, #7 skipped 13 1, #7 skipped 12 1, #7 skipped 11 1, #7 success 10 1"
expect admitted "a comment that is no command, while its run is not skipped yet" 13 1 "#7 null 13 1, comment null 12 1, #7 success 11 1, #7 success 10 1"
expect refused "cancelled and failed runs spend attempts" 13 1 "#7 null 13 1, #7 cancelled 12 1, #7 failure 11 1, #7 cancelled 10 1"
expect admitted "runs of another pull request" 14 1 "#7 null 14 1, #70 success 13 1, #8 success 12 1, #8 success 11 1, #7 success 10 1"
expect refused "a re-run spends an attempt" 12 1 "#7 null 12 1, #7 success 11 2, #7 success 10 1"
expect admitted "a later command in the queue does not take the place of an earlier one" 12 1 "#7 null 13 1, #7 null 12 1, #7 success 11 1, #7 success 10 1"
expect refused "a re-run of the oldest run counts the newer ones" 10 2 "#7 success 12 1, #7 success 11 1, #7 null 10 2"
expect admitted "the history does not show this run yet" 12 1 "#7 success 11 1, #7 success 10 1"
expect refused "the history does not show this attempt yet" 10 2 "#7 success 12 1, #7 success 11 1, #7 success 10 1"
expect admitted "an ordinary issue has no limit" 13 1 "#7 success 12 5" ""
expect error "no history, no admission" 10 1 fail
exit $status
