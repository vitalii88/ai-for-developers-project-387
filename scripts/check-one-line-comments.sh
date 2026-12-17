#!/bin/sh
# Fails on a comment of more than one line (two // lines, or a /* opened without closing), printing file:line; a bare // or a directive is no comment
status=0
for f in "$@"; do
  case "$f" in
    *.sql) mark='^--' ;;
    *.go | *.ts | *.tsx | *.js | *.mjs | *.cjs | *.tsp | *.pkl) mark='^//' ;;
    *) mark='^#' ;;
  esac
  awk -v f="$f" -v mark="$mark" '
    { line = $0; sub(/^[ \t]+/, "", line) }
    mark == "^//" && line ~ /^(\{)?\/\*/ && line !~ /\*\// { print f ":" NR ": block comment spans more than one line"; bad = 1 }
    line == "//" { next }
    line ~ mark && line !~ /^(\/\/go:|\/\/nolint|\/\/ ?eslint-|\/\/ ?@ts-|\/\/\/|#!)/ {
      if (prev) { print f ":" NR ": comment spans more than one line"; bad = 1 }
      prev = 1; next
    }
    { prev = 0 }
    END { exit bad }
  ' "$f" || status=1
done
exit $status
