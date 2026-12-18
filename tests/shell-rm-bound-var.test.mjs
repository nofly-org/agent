import { test } from 'node:test';
import assert from 'node:assert/strict';

import { localScan } from '../src/detect/signals/scan.mjs';

const grade = (t) => {
  const f = localScan(t, { categories: ['shell'] }).findings.filter((x) => /Recursive force delete/.test(x.title ?? x.label ?? ''));
  return f.some((x) => x.severity === 'HIGH' || x.severity === 'CRITICAL') ? 'HIGH' : f.length ? 'MEDIUM' : 'NONE';
};

test('a variable the script sets to a temp or sub-folder is a local delete, not a protected path', () => {
  for (const t of [
    'FAKE_ROOT=\ncleanup() { rm -rf "$FAKE_ROOT"; }\nFAKE_ROOT=$(mktemp -d)\ntrap cleanup EXIT\n',
    'VERSIONS_DIR="${PYENV_ROOT}/versions"\nrm -rf "$VERSIONS_DIR"\nmkdir -p "$VERSIONS_DIR"\n',
    'export TMP="$BATS_TMPDIR"/build-test\nteardown() {\n  rm -fr "${TMP:?}"\n}\n',
  ]) {
    assert.equal(grade(t), 'MEDIUM', t);
  }
});

test('a variable set to home or root, rebound in a loop, or never set stays a protected path', () => {
  for (const t of [
    'DIR="$HOME"\nrm -rf "$DIR"\n',
    'DIR="${BASE}/cache"\nfor DIR in / /etc; do rm -rf "$DIR"; done\n',
    'rm -rf "${TARGET:?}"\n',
    'ROOT=$(mktemp -d)\nROOT=/\nrm -rf "$ROOT"\n',
    'DIR="${BASE}/../.."\nrm -rf "$DIR"\n',
  ]) {
    assert.equal(grade(t), 'HIGH', t);
  }
});
