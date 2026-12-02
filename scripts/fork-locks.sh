# Shared by the local fork and Foundry fork suite. Source from a POSIX shell.
shared="/Volumes/Extreme SSD/Projects/grokbot/.locks"
if [ ! -d "$shared" ]; then shared="${TMPDIR:-/tmp}/goral-locks"; fi
LOCK="${GORAL_CHAIN_LOCK:-$shared/chain}"
HEAVY="${GORAL_HEAVY_LOCK:-$shared/heavy}"
take() {
  dir=$1; marker=$2; value=$3
  mkdir -p "$(dirname "$dir")"
  until mkdir "$dir" 2>/dev/null; do
    owner=$(sed -nE 's/^([0-9]+)$/\1/p;s/^.*pid=([0-9]+)( .*)?$/\1/p' "$dir/$marker" 2>/dev/null || :)
    if [ -n "$owner" ] && ! kill -0 "$owner" 2>/dev/null; then
      rm -rf "$dir"
      continue
    fi
    sleep 30
  done
  echo "$value" > "$dir/$marker"
}

release_own_locks() {
  [ "$(cat "$HEAVY/pid" 2>/dev/null)" != "$$" ] || rm -rf "$HEAVY"
  [ "$(cat "$LOCK/owner" 2>/dev/null)" != "goral pid=$$" ] || rm -rf "$LOCK"
}

take_fork_locks() {
  trap release_own_locks EXIT
  trap 'exit 1' HUP INT TERM
  take "$LOCK" owner "goral pid=$$"
  take "$HEAVY" pid "$$"
}
