#!/bin/sh
# Prints one version's section of a Keep a Changelog file, without its heading:
#   release-notes.sh <version> <changelog>
# Exits 1, with a GitHub Actions error, if the file has no section for the version
# or the section is empty. release.yml's github-release job uses it for the notes;
# web/src/lib/releaseNotes.test.ts runs it.
set -eu

version="$1"
changelog="$2"

# From the line after the version's heading to the next version's or a trailing
# link-reference definition block, without leading or trailing blank lines.
notes=$(awk -v head="## [${version}]" \
  'index($0, head) == 1 {found = 1; next} found && (/^## \[/ || /^\[[^]]+\]:[[:space:]]/) {exit} found' "$changelog" \
  | sed -e '/./,$!d' \
  | awk 'NF {last = NR} {lines[NR] = $0} END {for (i = 1; i <= last; i++) print lines[i]}')

if [ -z "$notes" ]; then
  echo "::error::$changelog has no section for ${version}" >&2
  exit 1
fi

printf '%s\n' "$notes"
