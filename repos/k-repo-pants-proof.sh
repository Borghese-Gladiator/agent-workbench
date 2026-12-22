#!/bin/sh
# Usage: k-repo-pants-proof.sh <report.xml> <test files...>
# Runs awb proof tests with Pants. Pants ignores dot folders, so the tests go to a temporary package with its own BUILD file.
set -u
report="$1"
shift
dest=python/klaviyo/awb_proof
reports=dist/awb-reports
rm -rf "$dest" "$reports"
mkdir -p "$dest"
touch "$dest/__init__.py"
printf 'python_tests(name="tests")\n' > "$dest/BUILD"
for f in "$@"; do
  cp "$f" "$dest/$(basename "$f")"
done
pants test --test-report --test-report-dir="$reports" "$dest::"
code=$?
find "$reports" -name '*.xml' -exec cat {} + > "$report"
rm -rf "$dest" "$reports"
exit $code
