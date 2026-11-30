# Shared by the local fork and Foundry fork suite. Source from a POSIX shell.
LOCK="${GORAL_CHAIN_LOCK:-/Volumes/Extreme SSD/Projects/grokbot/.locks/chain}"
HEAVY="${GORAL_HEAVY_LOCK:-/Volumes/Extreme SSD/Projects/grokbot/.locks/heavy}"
take() {
  dir=$1; marker=$2; value=$3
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
