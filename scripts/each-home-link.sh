#!/usr/bin/env bash
# Reads home-links for the shell scripts. Source it; it isn't run on its own.

# each_home_link <repo root> <command>: runs <command> <repo path> <home path> for every entry.
each_home_link() {
  local root="$1" command="$2"
  local source dest extra
  while read -r source dest extra <&3 || [[ -n "$source" ]]; do
    [[ -z "$source" || "$source" == \#* ]] && continue
    # An empty home path would be $HOME itself, which install.sh --force would move away.
    if [[ -z "$dest" || -n "$extra" ]]; then
      echo "ERROR home-links: expected two paths, got: $source $dest $extra" >&2
      return 1
    fi
    "$command" "$source" "$dest"
  done 3<"$root/home-links"
}
