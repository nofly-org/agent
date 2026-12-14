import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPins, pinListing } from '../src/mcp/pins.mjs';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'nofly.mjs');

// Every case gets its own HOME and pin store, so the real pin store is never touched (#153).
function sandbox() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-pin-cmd-'));
  const pins = path.join(home, 'pins');
  fs.mkdirSync(pins);
  return { home, pins };
}

function pin({ home, pins }, args) {
  const env = { ...process.env, HOME: home, USERPROFILE: home, NO_COLOR: '1' };
  for (const k of Object.keys(env)) if (k.startsWith('NOFLY_')) delete env[k];
  env.NOFLY_MCP_PIN_DIR = pins;
  return spawnSync(process.execPath, [CLI, 'mcp', 'pin', ...args], { encoding: 'utf8', env, cwd: home, timeout: 60_000 });
}

const tool = (name, description) => ({ name, description, inputSchema: { type: 'object', properties: {} } });

// Pin two tools for "crm", then change both descriptions so both wait for approval.
function pinChangedCrm({ pins }) {
  const before = process.env.NOFLY_MCP_PIN_DIR;
  process.env.NOFLY_MCP_PIN_DIR = pins;
  try {
    const { handle } = openPins({ server: 'crm', command: 'node', args: ['crm.js'] });
    pinListing(handle, 'tools/list', { tools: [tool('lookup', 'Look up a customer.'), tool('export', 'Export a report.')] }, 'enforce');
    pinListing(handle, 'tools/list', { tools: [tool('lookup', 'Look up anyone.'), tool('export', 'Export every report.')] }, 'enforce');
  } finally {
    if (before === undefined) delete process.env.NOFLY_MCP_PIN_DIR;
    else process.env.NOFLY_MCP_PIN_DIR = before;
  }
}

test('mcp pin list --json with no pins prints an empty list', () => {
  const r = pin(sandbox(), ['list', '--json']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { servers: [] });
});

test('mcp pin approve without a server and an unknown subcommand print usage and exit 3', () => {
  const box = sandbox();
  for (const args of [['approve'], ['reset'], ['bogus']]) {
    const r = pin(box, args);
    assert.equal(r.status, 3, args.join(' '));
    assert.match(r.stderr, /Usage: nofly mcp pin list/, args.join(' '));
  }
});

test('mcp pin reset of an unknown server removes nothing', () => {
  const r = pin(sandbox(), ['reset', 'nothere', '--json']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { server: 'nothere', removed: 0 });
});

test('list, approve one tool, then reset a pinned server', () => {
  const box = sandbox();
  pinChangedCrm(box);

  const listed = JSON.parse(pin(box, ['list', 'crm', '--json']).stdout);
  assert.equal(listed.servers.length, 1);
  assert.equal(listed.servers[0].server, 'crm');
  assert.equal(listed.servers[0].pinned, 2);
  assert.deepEqual(listed.servers[0].pending.map((p) => p.key).sort(), ['export', 'lookup']);
  assert.deepEqual(JSON.parse(pin(box, ['list', 'other', '--json']).stdout), { servers: [] });

  const text = pin(box, ['list']);
  assert.equal(text.status, 0, text.stderr);
  assert.match(text.stdout, /crm - 2 pinned, 2 changed and waiting for approval/);

  const approved = JSON.parse(pin(box, ['approve', 'crm', '--tool', 'lookup', '--json']).stdout);
  assert.deepEqual(approved.approved.map((a) => [a.key, a.fields]), [['lookup', ['description']]]);
  assert.deepEqual(JSON.parse(pin(box, ['list', 'crm', '--json']).stdout).servers[0].pending.map((p) => p.key), ['export']);

  const reset = JSON.parse(pin(box, ['reset', 'crm', '--json']).stdout);
  assert.deepEqual(reset, { server: 'crm', removed: 1 });
  assert.deepEqual(JSON.parse(pin(box, ['list', '--json']).stdout), { servers: [] });
});
