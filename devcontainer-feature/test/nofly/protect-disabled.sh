#!/usr/bin/env bash
set -euo pipefail

source dev-container-features-test-lib

check "NoFly CLI remains installed" nofly --version
check "Post-create script exists" test -f /usr/local/share/nofly/post-create.sh
check "Post-create script is executable" test -x /usr/local/share/nofly/post-create.sh

temp_dir=$(mktemp -d)
trap 'rm -rf "$temp_dir"' EXIT
export NOFLY_TEST_LOG="$temp_dir/invocations"
touch "$NOFLY_TEST_LOG"
cat > "$temp_dir/nofly" <<'EOF'
#!/usr/bin/env sh
printf '%s\n' "$*" >> "$NOFLY_TEST_LOG"
EOF
chmod +x "$temp_dir/nofly"

# Only this invocation sees the fake CLI; the installed CLI check above is real.
check "Post-create runs with isolated CLI" env PATH="$temp_dir:$PATH" /usr/local/share/nofly/post-create.sh
check "Fake CLI handled version probe" grep -Fxq -- '--version' "$NOFLY_TEST_LOG"
check "Fake CLI handled doctor" grep -Fxq -- 'doctor' "$NOFLY_TEST_LOG"
check "Protection is disabled" bash -c '! grep -Eq "^protect([[:space:]]|$)" "$NOFLY_TEST_LOG"'
check "Rules remain disabled by default" bash -c '! grep -Eq "^rules([[:space:]]|$)" "$NOFLY_TEST_LOG"'

reportResults
