#!/usr/bin/env bash
# Checks Reals.lean. Fetches Mathlib into the given folder the first time: 8 GB on disk, about a minute on a fast network.
#
#   lean/mathlib/check.sh <folder> [more.lean ...]     the others are checked after it and may use it
set -euo pipefail
here=$(realpath "$(dirname "$0")"); mkdir -p "$1"; work=$(realpath "$1"); shift
more=(); for file in "$@"; do more+=("$(realpath "$file")"); done
cp "$here/../lean-toolchain" "$work/"
cat > "$work/lakefile.lean" <<'EOF'
import Lake
open Lake DSL
package reals
require mathlib from git "https://github.com/leanprover-community/mathlib4.git" @ "v4.37.0"
EOF
(cd "$here/.." && lake build WebGMELean.Always > /dev/null)
cd "$work"
[ -d .lake/packages/mathlib/.lake/build/lib ] || { lake update && lake exe cache get; } > mathlib.log 2>&1
LEAN_PATH="$(env -u LEAN_PATH lake env printenv LEAN_PATH):$here/../.lake/build/lib/lean:$work${EXTRA_LEAN_PATH:+:$EXTRA_LEAN_PATH}"
export LEAN_PATH
cp "$here/Reals.lean" . && lean -DautoImplicit=false -o Reals.olean Reals.lean
for file in "${more[@]}"; do lean -DautoImplicit=false "$file"; done
