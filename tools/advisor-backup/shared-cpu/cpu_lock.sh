# Shared CPU lock for heavy runs on this PC (bspline + DDCS). Source it, then:
#   cpu_lock_take <project> "<what>" "<eta>"   # blocks until held; heavy run follows
#   cpu_lock_release <project>                  # also run from a trap EXIT
#   cpu_lock_status                             # prints holder / waiters
# CLI: bash cpu_lock.sh status
# Lock = mkdir ~/.shared-cpu/lock (atomic). Holder file lock/holder.txt:
#   project=.. what=.. start=<epoch> eta=.. pid=<windows pid> host=<hostname>
# Stale ONLY when the holder pid is dead on this host, or older than 4 h (backstop).
# Fairness: CPU_LOCK_TURNS slot pattern (ddcs 3 : bspline 1, temporary); a waiting slot owner goes first, a pass uses the slot.
# SHORT-JOB SIDE LANE (Fred 2026-10-18: "a small run can run beside another, that's fine"): a take whose eta is <= CPU_LOCK_SHORT_MIN
# minutes runs BESIDE the main holder, in its own one-place lane ($CPU_LOCK_ROOT/side): at most ONE side job at a time, it never
# uses a turn slot, and an overrun past 2x its eta is logged to short-overrun.log. Full gates keep the main lock and the turns.
# Heavy = full suites, gates, matrix/Chrome sweeps, timing probes. Light work never takes it.
# Existing per-project locks (gate_running, probes, ddcs-playwright-runner.lock) stay as they are.

CPU_LOCK_ROOT="${CPU_LOCK_ROOT:-$HOME/.shared-cpu}"
CPU_LOCK_DIR="$CPU_LOCK_ROOT/lock"
CPU_LOCK_BACKSTOP_S=14400
CPU_LOCK_POLL_S=30
CPU_LOCK_SIDE_DIR="$CPU_LOCK_ROOT/side"
CPU_LOCK_SHORT_MIN=5
# THE ETA, IN MINUTES (Fred 2026-12-06, "Agreed", after a DDCS full suite declared "1 h 40" was read as 1 minute and ran 45 min in
# the side lane beside a Sketch-Studio merge gate). Hours are understood: "1 h 40", "1h40", "1.5h", "2 hours", "1 hr 05". Anything
# else is the first number, as minutes: "~25min", "8m", "10 min", "100", "5". Empty when there is no number ("?"): an eta the lock
# cannot read NEVER takes the side lane, it goes to the main lane.
_cpu_eta_min() {
  if [[ "$1" =~ ^[^0-9]*([0-9]+)([.,]([0-9]))?[[:space:]]*h(r|rs|our|ours)?([[:space:]]*([0-9]+)|[^a-zA-Z0-9]|$) ]]; then
    echo $(( 10#${BASH_REMATCH[1]} * 60 + 10#${BASH_REMATCH[3]:-0} * 6 + 10#${BASH_REMATCH[6]:-0} ))
  elif [[ "$1" =~ ([0-9]+) ]]; then echo $(( 10#${BASH_REMATCH[1]} )); fi
}
# A run that calls itself a FULL SUITE or a FULL GATE is never a short job, whatever eta it declares: it takes the main lane.
_cpu_says_full() { [[ "$1" =~ (^|[^a-zA-Z])[Ff][Uu][Ll][Ll][[:space:]_-]?([Ss][Uu][Ii][Tt][Ee]|[Gg][Aa][Tt][Ee]) ]]; }
_cpu_side_field() { sed -n "s/^$1=//p" "$CPU_LOCK_SIDE_DIR/holder.txt" 2>/dev/null | head -1; }
# Turn pattern (Fred 2026-10-17: "let ddcs use the cpu 3 to 1"; "if you don't take the turn you can pass it, and it
# counts as 1"): slots repeat in this order; every take advances the slot pointer by one, whoever takes it. A project
# may take the current slot if it owns it, or if the owner is not waiting (a pass, which still uses up that slot).
# Fred 2026-11-23 (via the Sketch-Studio advisor + asked here: "Yes, do it"): Sketch-Studio joined -> equal turns ddcs / bspline / sketch.
CPU_LOCK_TURNS="ddcs bspline sketch"
_cpu_slot_owner() { local -a t=($CPU_LOCK_TURNS); echo "${t[$(( $1 % ${#t[@]} ))]}"; }
_cpu_waiting() { local f="$CPU_LOCK_ROOT/waiting.$1"; [ -e "$f" ] && [ $(( $(date +%s) - $(date -r "$f" +%s) )) -lt 600 ]; }

_cpu_winpid() { cat "/proc/${1:-$$}/winpid" 2>/dev/null || echo "${1:-$$}"; }
# Progress board "Shared PC" row (DDCS advisor's proposal, Fred 2026-10-17). Silent on any failure. The key is read at
# runtime and handed to curl through its config on stdin (printf is a builtin), so it never appears in a command line.
_cpu_board_pc() {
  [ "$CPU_LOCK_ROOT" = "$HOME/.shared-cpu" ] || return 0   # a scratch/test lock root never posts to the LIVE board (it wiped a real holder, 2026-10-18)
  local k; k=$(cat "$HOME/.ddcs-bridge/progress-push-key.txt" 2>/dev/null) || return 0; [ -n "$k" ] || return 0
  printf 'url = "https://progress-board.dansemur.workers.dev/pc?k=%s"\n' "$k" \
    | curl -s -m 5 -K - -A "Mozilla/5.0" -H "Content-Type: application/json" -d "$1" >/dev/null 2>&1 || true
}
_cpu_field() { sed -n "s/^$1=//p" "$CPU_LOCK_DIR/holder.txt" 2>/dev/null | head -1; }
_cpu_pid_alive() { tasklist //FI "PID eq $1" //NH 2>/dev/null | grep -q " $1 "; }

_cpu_lock_stale() {
  [ -d "$CPU_LOCK_DIR" ] || return 1
  local pid start host now
  pid=$(_cpu_field pid); start=$(_cpu_field start); host=$(_cpu_field host); now=$(date +%s)
  [ -z "$pid" ] && [ -z "$start" ] && return 1          # being written right now
  [ -n "$start" ] && [ $((now - start)) -gt $CPU_LOCK_BACKSTOP_S ] && return 0
  [ -n "$host" ] && [ "$host" != "$(hostname)" ] && return 1
  [ -n "$pid" ] && ! _cpu_pid_alive "$pid" && return 0
  return 1
}


cpu_lock_take() {
  local project=$1 what=$2 eta=${3:-?} pid announced=
  pid=$(_cpu_winpid "${CPU_LOCK_PID:-$$}")
  mkdir -p "$CPU_LOCK_ROOT"
  local em; em=$(_cpu_eta_min "$eta")
  if [ -z "$em" ]; then echo "cpu_lock: eta '$eta' has no number the lock can read -- main lane"
  elif [[ "$eta" =~ ([0-9]+) ]] && [ "$em" != "$(( 10#${BASH_REMATCH[1]} ))" ]; then echo "cpu_lock: eta '$eta' read as $em min"; fi
  if [ -n "$em" ] && [ "$em" -le "$CPU_LOCK_SHORT_MIN" ] && _cpu_says_full "$what"; then
    echo "cpu_lock: '$what' says FULL but declares $em min -- not a short job, main lane"; em=$(( CPU_LOCK_SHORT_MIN + 1 ))
  fi
  if [ -n "$em" ] && [ "$em" -le "$CPU_LOCK_SHORT_MIN" ]; then   # the SIDE LANE: one short job beside the main holder
    while :; do
      if [ -d "$CPU_LOCK_SIDE_DIR" ]; then
        local sp; sp=$(_cpu_side_field pid)
        if [ -n "$sp" ] && ! _cpu_pid_alive "$sp"; then rm -rf "$CPU_LOCK_SIDE_DIR"; echo "cpu_lock: removed a stale side job (pid $sp)"; fi
      fi
      if mkdir "$CPU_LOCK_SIDE_DIR" 2>/dev/null; then
        printf 'project=%s
what=%s
start=%s
eta=%s
pid=%s
host=%s
' "$project" "$what" "$(date +%s)" "$em" "$pid" "$(hostname)" > "$CPU_LOCK_SIDE_DIR/holder.txt"
        echo "cpu_lock: short job running beside the main lane ($project: $what, eta ${em} min)"; return 0
      fi
      [ -z "$announced" ] && { echo "cpu_lock: the side lane is busy ($(_cpu_side_field project): $(_cpu_side_field what)); waiting"; announced=1; }
      sleep 10
    done
  fi
  while :; do
    touch "$CPU_LOCK_ROOT/waiting.$project"
    if _cpu_lock_stale; then
      # rename (atomic) so only one taker claims the stale lock; put it back if it was not the one judged
      local spid sstart moved="$CPU_LOCK_DIR.stale.$$"
      spid=$(_cpu_field pid); sstart=$(_cpu_field start)
      if mv "$CPU_LOCK_DIR" "$moved" 2>/dev/null; then
        if [ "$(sed -n 's/^pid=//p' "$moved/holder.txt" 2>/dev/null)" = "$spid" ] \
           && [ "$(sed -n 's/^start=//p' "$moved/holder.txt" 2>/dev/null)" = "$sstart" ]; then
          echo "cpu_lock: removed stale lock (pid $spid, start $sstart)"; rm -rf "$moved"
        else
          mv "$moved" "$CPU_LOCK_DIR" 2>/dev/null || echo "cpu_lock: WARNING could not restore a fresh lock ($moved)"
        fi
      fi
    fi
    local turn owner; turn=$(cat "$CPU_LOCK_ROOT/turn.txt" 2>/dev/null); turn=${turn:-0}
    owner=$(_cpu_slot_owner "$turn")
    if [ "$owner" != "$project" ] && _cpu_waiting "$owner" && [ ! -d "$CPU_LOCK_DIR" ]; then
      [ -z "$announced" ] && { echo "cpu_lock: slot $turn is $owner's turn (waiting) -- yielding"; announced=1; }
    elif mkdir "$CPU_LOCK_DIR" 2>/dev/null; then
      printf 'project=%s\nwhat=%s\nstart=%s\neta=%s\npid=%s\nhost=%s\n' \
        "$project" "$what" "$(date +%s)" "$eta" "$pid" "$(hostname)" > "$CPU_LOCK_DIR/holder.txt"
      echo $((turn + 1)) > "$CPU_LOCK_ROOT/turn.txt"      # the slot is used whoever took it (a pass counts as 1)
      echo "$project" > "$CPU_LOCK_ROOT/last-holder.txt"
      rm -f "$CPU_LOCK_ROOT/waiting.$project"
      echo "cpu_lock: held by $project ($what)"
      _cpu_board_pc "{\"holder\":\"$project\",\"what\":\"${what//\"/}\",\"eta\":\"${eta//\"/}\",\"since\":$(date +%s)000}"
      return 0
    else
      [ -z "$announced" ] && { echo "cpu_lock: waiting for $(_cpu_field project) ($(_cpu_field what), eta $(_cpu_field eta))"; announced=1; }
    fi
    sleep $CPU_LOCK_POLL_S
  done
}

cpu_lock_release() {
  local project=$1 me; me=$(_cpu_winpid "${CPU_LOCK_PID:-$$}")
  if [ -d "$CPU_LOCK_SIDE_DIR" ] && [ "$(_cpu_side_field pid)" = "$me" ]; then   # this process's short job
    local st em el; st=$(_cpu_side_field start); em=$(_cpu_side_field eta); el=$(( $(date +%s) - ${st:-0} ))
    [ -n "$em" ] && [ $el -gt $(( em * 120 )) ] && echo "$(date '+%F %T') $project overran: $(_cpu_side_field what) took $((el/60)) min, declared $em" >> "$CPU_LOCK_ROOT/short-overrun.log"
    rm -rf "$CPU_LOCK_SIDE_DIR"; echo "cpu_lock: short job done ($project)"; return 0
  fi
  [ -d "$CPU_LOCK_DIR" ] || return 0
  # Release only THIS process's hold (or a dead holder of this project): with several seats of one project on one PC, a
  # project-only match let one seat's exit drop another seat's live hold (DDCS advisor, 2026-10-18).
  local hp; hp=$(_cpu_field pid)
  if [ "$(_cpu_field project)" = "$project" ] && [ "$(_cpu_field host)" = "$(hostname)" ] && { [ "$hp" = "$me" ] || ! _cpu_pid_alive "$hp"; }; then
    rm -rf "$CPU_LOCK_DIR"; echo "cpu_lock: released by $project"
    _cpu_board_pc '{"holder":""}'
  fi
  rm -f "$CPU_LOCK_ROOT/waiting.$project"
}

cpu_lock_status() {
  if [ -d "$CPU_LOCK_DIR" ]; then
    echo "held: $(tr '\n' ' ' < "$CPU_LOCK_DIR/holder.txt" 2>/dev/null)"
    local hm hs; hm=$(_cpu_eta_min "$(_cpu_field eta)"); hs=$(_cpu_field start)   # what the lock UNDERSTOOD, so a wrong reading shows at once
    echo "  (eta read as ${hm:-?} min; running $(( ( $(date +%s) - ${hs:-$(date +%s)} ) / 60 )) min)"
    _cpu_lock_stale && echo "  (STALE: holder pid dead or > 4 h)"
  else echo "free"; fi
  if [ -d "$CPU_LOCK_SIDE_DIR" ]; then
    echo "side: $(tr '
' ' ' < "$CPU_LOCK_SIDE_DIR/holder.txt" 2>/dev/null)"
    local sm ss sr; sm=$(_cpu_side_field eta); ss=$(_cpu_side_field start); sr=$(( ( $(date +%s) - ${ss:-$(date +%s)} ) / 60 ))
    if [ -n "$sm" ] && [ "$sr" -gt $(( sm * 2 )) ]; then echo "  (OVERRUN: short job declared $sm min, running $sr min -- a job this long belongs in the main lane)"
    else echo "  (short job: declared ${sm:-?} min, running $sr min; limit $CPU_LOCK_SHORT_MIN)"; fi
  fi
  ls "$CPU_LOCK_ROOT"/waiting.* 2>/dev/null | sed 's#.*/waiting\.#waiting: #'
  local t; t=$(cat "$CPU_LOCK_ROOT/turn.txt" 2>/dev/null); t=${t:-0}
  echo "last holder: $(cat "$CPU_LOCK_ROOT/last-holder.txt" 2>/dev/null) | next slot: $t = $(_cpu_slot_owner "$t") (pattern: $CPU_LOCK_TURNS)"
  if [ -s "$CPU_LOCK_ROOT/short-overrun.log" ]; then echo "recent short-job overruns (past 2x the declared eta):"; tail -3 "$CPU_LOCK_ROOT/short-overrun.log" | sed 's/^/  /'; fi
}

# CLI entry only when executed, never when sourced. An if-block (not an && chain) so `source cpu_lock.sh` returns 0;
# the && form returned 1 when sourced and silently skipped `source ... && cpu_lock_take` (found by seat E, 2026-10-17).
if [ "${BASH_SOURCE[0]}" = "$0" ] && [ "$1" = status ]; then cpu_lock_status; fi
true
