#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
swiftc "$root/Renfo/Features/Account/GuildEmblemModel.swift" "$root/Renfo/Features/Account/GuildDirectoryModel.swift" "$root/Tests/GuildDirectoryContractTests.swift" -o "$temp/guild-directory-tests"
"$temp/guild-directory-tests"
