#!/bin/sh
# Read-only snapshots. Usage: sh collect-processes.sh [interval_seconds [count]]
# No arguments: one snapshot. No sudo; process names only, no command arguments.
set -eu
[ "$(uname -s)" = Darwin ] || { echo "macOS required" >&2; exit 1; }
export LC_ALL=C
interval=${1:-5}
count=${2:-1}
case "$interval" in ''|*[!0-9]*) echo "Invalid interval" >&2; exit 2;; esac
case "$count" in ''|*[!0-9]*) echo "Invalid count" >&2; exit 2;; esac
[ "$interval" -ge 1 ] && [ "$interval" -le 3600 ] && [ "$count" -ge 1 ] && [ "$count" -le 120 ] || { echo "Interval 1-3600; count 1-120" >&2; exit 2; }
boot=$(sysctl -n kern.boottime | sed -n 's/.*sec = \([0-9][0-9]*\),.*/\1/p')
[ -n "$boot" ] || { echo "Could not determine boot time" >&2; exit 1; }
i=1
while [ "$i" -le "$count" ]; do
  printf 'JUN_PROCESS_LAB_V1\ncaptured_at=%s\nboot=%s\n[processes]\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$boot"
  # lstart is a five-field local time; TZ=UTC makes it consistent.
  TZ=UTC ps -axo pid=,ppid=,rss=,vsz=,lstart=,comm= | awk '
    NF >= 10 && $1 ~ /^[0-9]+$/ && $2 ~ /^[0-9]+$/ && $3 ~ /^[0-9]+$/ && $4 ~ /^[0-9]+$/ {
      name=$10; for(i=11;i<=NF;i++) name=name " " $i
      sub(/^.*\//,"",name)
      printf "%s\t%s\t%s\t%s\t%s %s %s %s %s\t%s\n",$1,$2,$3,$4,$5,$6,$7,$8,$9,name
    }'
  printf '[END]\n'
  i=$((i+1))
  [ "$i" -gt "$count" ] || sleep "$interval"
done
