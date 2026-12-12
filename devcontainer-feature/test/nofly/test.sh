#!/usr/bin/env bash
set -euo pipefail

source dev-container-features-test-lib

check "NoFly CLI is installed" nofly --version
check "Post-create script exists" test -f /usr/local/share/nofly/post-create.sh
check "Post-create script is executable" test -x /usr/local/share/nofly/post-create.sh

reportResults
