#!/bin/sh
# Usage: fender-jest-proof.sh <report.xml> <test files...>
# Runs each proof test in the package it imports from, with that package's jest config, so Yarn PnP resolves its imports.
# The package is the path in the test import: ../<package path>/src/... .
# A test that imports only package names uses the package of the changed files against AWB_FENDER_BASE (default origin/master).
set -u
report="$1"
shift
: > "$report"
tmp=$(mktemp -d)
status=0
reporter=$(yarn node -p "require.resolve('jest-junit')")

root=$(git rev-parse --show-toplevel 2>/dev/null || pwd)

changed() {
  merge=$(git merge-base HEAD "${AWB_FENDER_BASE:-origin/master}" 2>/dev/null) || return 0
  git diff --name-only "$merge" HEAD | while read -r f; do
    p=$(printf '%s' "${f%/*}" | cut -d/ -f1-3)
    [ -d "$root/$p" ] && [ -f "$root/$p/jest.config.ts" ] && printf '%s\n' "$p"
  done | sort -u
}

package_of() {
  if [ -n "${AWB_FENDER_PACKAGE:-}" ]; then printf '%s\n' "$AWB_FENDER_PACKAGE"; return; fi
  p=$(sed -n 's#.*\.\./\([A-Za-z0-9_./-]*\)/src/.*#\1#p' "$1" | head -1)
  if [ -z "$p" ]; then p=$(changed | head -1); fi
  printf '%s\n' "$p"
}

pkgs=""
for f in "$@"; do
  p=$(package_of "$f")
  if [ -z "$p" ]; then
    echo "fender-jest-proof: no package for $f. Import the code under test as ../<package path>/src/..." >&2
    status=2
    continue
  fi
  case " $pkgs " in *" $p "*) ;; *) pkgs="$pkgs $p" ;; esac
done

for pkg in $pkgs; do
  if [ ! -f "$pkg/jest.config.ts" ]; then
    echo "fender-jest-proof: $pkg has no jest.config.ts" >&2
    status=2
    continue
  fi
  dest="$pkg/src/__awb_proof__"
  rm -rf "$dest"
  mkdir -p "$dest"
  for f in "$@"; do
    [ "$(package_of "$f")" = "$pkg" ] || continue
    name=$(basename "$f" .ts)
    sed "s#'\.\./$pkg/src/#'../#g; s#\"\.\./$pkg/src/#\"../#g" "$f" > "$dest/$name.tsx"
  done
  out="$tmp/$(printf '%s' "$pkg" | tr '/' '_').xml"
  JEST_JUNIT_OUTPUT_FILE="$out" JEST_JUNIT_CLASSNAME="{filename}" JEST_JUNIT_ADD_FILE_ATTRIBUTE=true \
    yarn jest "$dest" --config "$pkg/jest.config.ts" --reporters=default --reporters="$reporter"
  code=$?
  [ $code -eq 0 ] || status=$code
  [ -f "$out" ] && cat "$out" >> "$report"
  rm -rf "$dest"
done
rm -rf "$tmp"
exit $status
