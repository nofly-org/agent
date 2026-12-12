#!/usr/bin/env bash
set -euo pipefail

source dev-container-features-test-lib

# Keep this immutable npm version in sync with scenarios.json.
expected_version=0.3.62

check_cli_version() {
    local actual
    actual=$(nofly --version) || return
    test "$actual" = "$expected_version"
}

check_package_version() {
    local installed
    installed=$(npm ls -g @nofly/agent --depth=0 --json) || return
    node -e 'const pkg = JSON.parse(process.argv[1]); process.exit(pkg.dependencies?.["@nofly/agent"]?.version === process.argv[2] ? 0 : 1)' "$installed" "$expected_version"
}

check "CLI reports exact pinned version" check_cli_version
check "Global npm package matches pinned version" check_package_version

reportResults
