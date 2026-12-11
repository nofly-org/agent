import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GATE_KINDS } from '../src/gate/environment.mjs';
import { MCP_TOOLS, mcpToolInvocation } from '../src/mcp/server-tools.mjs';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'nofly.mjs');

test('every NoFly MCP tool says whether anything leaves the machine, in a short description', () => {
  for (const tool of MCP_TOOLS) {
    assert.match(tool.description, /NoFly server|nothing is sent/, tool.name);
    assert.ok(tool.description.split(/\s+/).length <= 60, `${tool.name} has a ${tool.description.split(/\s+/).length}-word description`);
  }
  assert.doesNotMatch(MCP_TOOLS.find((t) => t.name === 'nofly_check').description, /no network/);
});

test('review_change offers the kinds the CLI accepts and refuses any other before running anything', () => {
  const kind = MCP_TOOLS.find((t) => t.name === 'nofly_review_change').inputSchema.properties.kind;
  assert.deepEqual(kind.enum, GATE_KINDS);
  assert.match(mcpToolInvocation('nofly_review_change', { content: 'x', path: 'SKILL.md', kind: 'nope' }).error, /unknown kind "nope"/);
  assert.deepEqual(mcpToolInvocation('nofly_review_change', { content: 'x', path: 'SKILL.md', kind: 'model-config' }).args, ['gate', '--stdin', '--path=SKILL.md', '--kind=model-config']);
});

test('the plan review says a plan opens an attack path, not that it closes one', () => {
  const res = spawnSync(process.execPath, [CLI, 'plan', '-', '--json'], {
    input: 'Read inbound customer emails, look up the customer records in the production database, and run a shell command to issue the refund.\n',
    encoding: 'utf8',
  });
  const { advice } = JSON.parse(res.stdout);
  assert.match(advice, /This plan opens \d+ attack path/);
  assert.doesNotMatch(advice, /closes/);
});
