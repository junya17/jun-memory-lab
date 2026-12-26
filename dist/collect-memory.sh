#!/bin/sh
# Read-only macOS memory snapshot. No sudo, network, or process contents.
(
  if [ "$(uname -s)" != "Darwin" ]; then
    printf '%s\n' 'Error: This collector requires macOS.' >&2
  else
    export LC_ALL=C
    printf 'JUN_MEMORY_LAB_V1\n'
    printf 'captured_at='; date -u '+%Y-%m-%dT%H:%M:%SZ'
    printf 'architecture='; uname -m
    printf 'macos_version='; sw_vers -productVersion
    printf 'ram_bytes='; sysctl -n hw.memsize
    printf 'boot_time='; sysctl -n kern.boottime
    printf '\n[vm_stat]\n'; vm_stat
    printf '\n[swap]\n'; sysctl -n vm.swapusage
    printf '\n[pressure]\n'
    if command -v memory_pressure >/dev/null 2>&1; then memory_pressure -Q; fi
    printf '\n[END]\n'
  fi
)
