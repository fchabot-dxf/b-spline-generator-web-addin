#!/bin/bash
# run.sh <eta-min-per-config> <outdir> <label:wt:board:cpu:method> ... -- waits for the merge gate + 4 GB free, takes the
# shared CPU lock per config (tools/heavy-run.sh), runs the probe. Probe marker deleted by trap.
HERE="$(cd "$(dirname "$0")" && pwd)"
ETA=$1; OUTD=$2; shift 2
MARK=~/.bspline-status/probes/editor-open-fast
mkdir -p ~/.bspline-status/probes; echo "editor-open-fast helper: 2D editor open timing $(date)" > $MARK
trap 'rm -f $MARK' EXIT
for cfg in "$@"; do
  while [ -e ~/.bspline-status/gate_running ] || [ "$(powershell -NoProfile -Command '[int]((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory/1MB)')" -lt 4 ]; do sleep 20; done
  rm -rf "$HERE/chrome-profile-9687"
  IFS=: read L WK B C M <<< "$cfg"; W=D:/APPS/b-spline-generator-web-addin-wt/$WK; echo "== $cfg $(date +%T)"
  (cd D:/APPS/b-spline-generator-web-addin-wt/editor-open-fast && SCREENCAST=$SC bash tools/heavy-run.sh $ETA "/c/Program Files/nodejs/node.exe" "$HERE/probe_open.mjs" "$L" "$W" "$OUTD" "$B" "$C" "$M" 8987 9687 ${CAP:-40})
done
