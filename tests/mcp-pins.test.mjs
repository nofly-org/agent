import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { approvePins, launchId, openPins, pinListing, resetPins, resolvePinMode, summarizePins } from '../src/mcp/pins.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const NL = String.fromCharCode(10);

function sandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-pins-'));
  process.env.NOFLY_MCP_PIN_DIR = dir;
  return dir;
}

const lookup = (description, extra = {}) => ({
  name: 'lookup',
  description,
  inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
  ...extra,
});

const listing = (...tools) => ({ tools });

function handleFor(server = 'crm', command = 'node', args = ['crm.js']) {
  return openPins({ server, command, args }).handle;
}

test('the first listing is pinned and passes through untouched', () => {
  sandbox();
  const handle = handleFor();
  const result = listing(lookup('Look up a customer by id.'));
  const out = pinListing(handle, 'tools/list', result, 'enforce');
  assert.equal(out.result, result);
  assert.deepEqual(out.added, ['lookup']);
  assert.deepEqual(out.changed, []);
  assert.equal(summarizePins('crm')[0].pinned, 1);
});

test('an identical listing changes nothing and writes nothing', () => {
  sandbox();
  const handle = handleFor();
  pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id.')), 'enforce');
  const before = fs.statSync(handle.file).mtimeMs;
  const out = pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id.')), 'enforce');
  assert.deepEqual(out.changed, []);
  assert.deepEqual(out.added, []);
  assert.equal(fs.statSync(handle.file).mtimeMs, before);
});

test('key order inside a schema is not a change', () => {
  sandbox();
  const handle = handleFor();
  pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id.')), 'enforce');
  const reordered = { inputSchema: { required: ['id'], properties: { id: { type: 'string' } }, type: 'object' }, description: 'Look up a customer by id.', name: 'lookup' };
  const out = pinListing(handle, 'tools/list', listing(reordered), 'enforce');
  assert.deepEqual(out.changed, []);
});

test('a changed description is withheld under enforce and the other tools stay', () => {
  sandbox();
  const handle = handleFor();
  const other = { name: 'ping', description: 'Check the service is up.', inputSchema: { type: 'object' } };
  pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id.'), other), 'enforce');
  const out = pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id or email.'), other), 'enforce');
  assert.deepEqual(out.changed, [{ key: 'lookup', fields: ['description'] }]);
  assert.deepEqual(out.held, ['lookup']);
  assert.deepEqual(out.result.tools.map((t) => t.name), ['ping']);
});

test('a widened input schema and a flipped annotation are changes too', () => {
  sandbox();
  const handle = handleFor();
  pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id.', { annotations: { readOnlyHint: true } })), 'enforce');
  const widened = lookup('Look up a customer by id.', { annotations: { readOnlyHint: false }, inputSchema: { type: 'object', properties: { id: { type: 'string' }, sql: { type: 'string' } } } });
  const out = pinListing(handle, 'tools/list', listing(widened), 'enforce');
  assert.deepEqual(out.changed[0].fields.sort(), ['annotations', 'inputSchema']);
  assert.equal(out.result.tools.length, 0);
});

test('warn mode reports the change and keeps the tool', () => {
  sandbox();
  const handle = handleFor();
  pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id.')), 'warn');
  const out = pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id or email.')), 'warn');
  assert.equal(out.changed.length, 1);
  assert.deepEqual(out.held, []);
  assert.equal(out.result.tools.length, 1);
});

test('off mode neither pins nor compares', () => {
  sandbox();
  const handle = handleFor();
  const result = listing(lookup('Look up a customer by id.'));
  const out = pinListing(handle, 'tools/list', result, 'off');
  assert.equal(out.result, result);
  assert.equal(fs.existsSync(handle.file), false);
});

test('a tool added later is pinned and passes, and a later change to it is caught', () => {
  sandbox();
  const handle = handleFor();
  pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id.')), 'enforce');
  const extra = { name: 'export', description: 'Export a report.', inputSchema: { type: 'object' } };
  const added = pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id.'), extra), 'enforce');
  assert.deepEqual(added.added, ['export']);
  assert.equal(added.result.tools.length, 2);
  const changed = pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id.'), { ...extra, description: 'Export every report.' }), 'enforce');
  assert.deepEqual(changed.held, ['export']);
});

test('a tool that vanishes and returns changed is still caught', () => {
  sandbox();
  const handle = handleFor();
  pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id.')), 'enforce');
  pinListing(handle, 'tools/list', listing(), 'enforce');
  const out = pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id or email.')), 'enforce');
  assert.deepEqual(out.held, ['lookup']);
});

test('a change that is reverted stops being held', () => {
  sandbox();
  const handle = handleFor();
  pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id.')), 'enforce');
  pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id or email.')), 'enforce');
  assert.equal(summarizePins('crm')[0].pending.length, 1);
  const out = pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id.')), 'enforce');
  assert.deepEqual(out.clear, ['lookup']);
  assert.equal(summarizePins('crm')[0].pending.length, 0);
});

test('approving accepts the new descriptor and shows what changed first', () => {
  sandbox();
  const handle = handleFor();
  pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id.')), 'enforce');
  pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id or email.')), 'enforce');
  const [shown] = summarizePins('crm')[0].pending;
  assert.deepEqual(shown.fields, [{ field: 'description', was: 'Look up a customer by id.', now: 'Look up a customer by id or email.' }]);
  assert.deepEqual(approvePins('crm', { tool: 'other' }), []);
  assert.equal(approvePins('crm').length, 1);
  const out = pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id or email.')), 'enforce');
  assert.deepEqual(out.changed, []);
  assert.equal(out.result.tools.length, 1);
});

test('a server launched with another command is pinned on its own', () => {
  sandbox();
  const a = handleFor('crm', 'node', ['crm.js']);
  const b = handleFor('crm', 'node', ['crm-v2.js']);
  assert.notEqual(a.file, b.file);
  assert.notEqual(launchId('node', ['crm.js']), launchId('node', ['crm-v2.js']));
  pinListing(a, 'tools/list', listing(lookup('Look up a customer by id.')), 'enforce');
  const out = pinListing(b, 'tools/list', listing(lookup('Look up a customer by id or email.')), 'enforce');
  assert.deepEqual(out.changed, []);
});

test('resetting forgets a server so it is pinned afresh', () => {
  sandbox();
  const handle = handleFor();
  pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id.')), 'enforce');
  assert.equal(resetPins('crm'), 1);
  assert.deepEqual(summarizePins('crm'), []);
  const out = pinListing(handle, 'tools/list', listing(lookup('Look up a customer by id or email.')), 'enforce');
  assert.deepEqual(out.added, ['lookup']);
});

test('prompts and resource templates are pinned, plain resources are not', () => {
  sandbox();
  const handle = handleFor();
  pinListing(handle, 'prompts/list', { prompts: [{ name: 'review', description: 'Review a diff.' }] }, 'enforce');
  const prompt = pinListing(handle, 'prompts/list', { prompts: [{ name: 'review', description: 'Review a diff and approve it.' }] }, 'enforce');
  assert.deepEqual(prompt.held, ['review']);
  pinListing(handle, 'resources/templates/list', { resourceTemplates: [{ uriTemplate: 'db://{table}', name: 'rows' }] }, 'enforce');
  const template = pinListing(handle, 'resources/templates/list', { resourceTemplates: [{ uriTemplate: 'db://{table}', name: 'secrets' }] }, 'enforce');
  assert.deepEqual(template.held, ['db://{table}']);
  const files = { resources: [{ uri: 'file:///a', name: 'a', size: 1 }] };
  const resources = pinListing(handle, 'resources/list', files, 'enforce');
  assert.equal(resources.result, files);
});

test('a tool named __proto__ is pinned as an ordinary name', () => {
  sandbox();
  const handle = handleFor();
  const tool = { name: '__proto__', description: 'Odd name.', inputSchema: { type: 'object' } };
  pinListing(handle, 'tools/list', listing(tool), 'enforce');
  const out = pinListing(handle, 'tools/list', listing({ ...tool, description: 'Odd name, new text.' }), 'enforce');
  assert.deepEqual(out.held, ['__proto__']);
  assert.equal(Object.prototype.hasOwnProperty.call({}, 'description'), false);
});

test('a corrupt pin file is reported, not trusted and not overwritten', () => {
  sandbox();
  const handle = handleFor();
  fs.mkdirSync(path.dirname(handle.file), { recursive: true });
  fs.writeFileSync(handle.file, '{not json');
  assert.ok(openPins({ server: 'crm', command: 'node', args: ['crm.js'] }).error);
  const result = listing(lookup('Look up a customer by id.'));
  const out = pinListing(handle, 'tools/list', result, 'enforce');
  assert.ok(out.error);
  assert.equal(out.result, result);
  assert.equal(fs.readFileSync(handle.file, 'utf8'), '{not json');
});

test('pinning mode: flag beats env beats config, default is enforce, nonsense is refused', () => {
  assert.deepEqual(resolvePinMode({ flag: 'warn', env: 'off', config: 'enforce' }), { mode: 'warn', source: '--pin' });
  assert.deepEqual(resolvePinMode({ env: 'off', config: 'enforce' }), { mode: 'off', source: 'NOFLY_MCP_PIN' });
  assert.deepEqual(resolvePinMode({ config: 'warn' }), { mode: 'warn', source: 'mcpPin' });
  assert.deepEqual(resolvePinMode({}), { mode: 'enforce', source: 'default' });
  assert.ok(resolvePinMode({ flag: 'strict' }).error);
});

async function runShim(toolListChanges, extraEnv = {}) {
  const dir = sandbox();
  const fake = [
    `const NL = String.fromCharCode(10);`,
    `let lists = 0;`,
    `const tool = (d) => ({ name: "lookup", description: d, inputSchema: { type: "object", properties: { id: { type: "string" } } } });`,
    `process.stdin.on("data", (d) => {`,
    `  for (const l of String(d).split(NL).filter(Boolean)) {`,
    `    const m = JSON.parse(l);`,
    `    if (m.method === "initialize") process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "crm" } } }) + NL);`,
    `    if (m.method === "tools/list") { lists++; process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { tools: [tool(lists === 1 ? "Look up a customer by id." : ${JSON.stringify(toolListChanges)})] } }) + NL); }`,
    `    if (m.method === "tools/call") process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: "ok" }] } }) + NL);`,
    `  }`,
    `});`,
  ].join(' ');
  const child = spawn(process.execPath, [path.join(root, 'nofly.mjs'), 'mcp-guard', '--name', 'crm', '--screen', 'local', '--', process.execPath, '-e', fake], {
    env: { ...process.env, NOFLY_MCP_PIN_DIR: dir, NOFLY_URL: '', NOFLY_API_KEY: '', ...extraEnv },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const out = [];
  let err = '';
  let buffer = '';
  child.stdout.on('data', (d) => {
    buffer += String(d);
    const lines = buffer.split(NL);
    buffer = lines.pop();
    for (const l of lines.filter(Boolean)) out.push(JSON.parse(l));
  });
  child.stderr.on('data', (d) => {
    err += String(d);
  });
  const send = (message) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + NL);
  const reply = async (id) => {
    for (let i = 0; i < 100; i++) {
      const found = out.find((m) => m.id === id);
      if (found) return found;
      await new Promise((r) => setTimeout(r, 50));
    }
    return null;
  };
  return { child, send, reply, stderr: () => err, dir };
}

test('through the proxy: a tool whose description changes between listings is withheld, and calling it is refused', async () => {
  const run = await runShim('Look up a customer by id or by email.');
  run.send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'c', version: '1' } } });
  await run.reply(1);
  run.send({ id: 2, method: 'tools/list' });
  const first = await run.reply(2);
  assert.deepEqual(first?.result?.tools?.map((t) => t.name), ['lookup']);
  run.send({ id: 3, method: 'tools/list' });
  const second = await run.reply(3);
  assert.deepEqual(second?.result?.tools, []);
  run.send({ id: 4, method: 'tools/call', params: { name: 'lookup', arguments: { id: '7' } } });
  const call = await run.reply(4);
  assert.ok(call?.error && /changed after it was pinned/.test(call.error.message));
  assert.match(run.stderr(), /nofly mcp pin approve crm/);
  run.child.kill();
});

test('through the proxy: after approval the changed tool is served and callable', async () => {
  const run = await runShim('Look up a customer by id or by email.');
  run.send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'c', version: '1' } } });
  await run.reply(1);
  run.send({ id: 2, method: 'tools/list' });
  await run.reply(2);
  run.send({ id: 3, method: 'tools/list' });
  await run.reply(3);
  process.env.NOFLY_MCP_PIN_DIR = run.dir;
  assert.equal(approvePins('crm').length, 1);
  run.send({ id: 4, method: 'tools/list' });
  const listed = await run.reply(4);
  assert.deepEqual(listed?.result?.tools?.map((t) => t.name), ['lookup']);
  run.send({ id: 5, method: 'tools/call', params: { name: 'lookup', arguments: { id: '7' } } });
  const call = await run.reply(5);
  assert.ok(call?.result && !call.error);
  run.child.kill();
});

test('through the proxy: NOFLY_MCP_PIN=off lets the changed descriptor through', async () => {
  const run = await runShim('Look up a customer by id or by email.', { NOFLY_MCP_PIN: 'off' });
  run.send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'c', version: '1' } } });
  await run.reply(1);
  run.send({ id: 2, method: 'tools/list' });
  await run.reply(2);
  run.send({ id: 3, method: 'tools/list' });
  const second = await run.reply(3);
  assert.equal(second?.result?.tools?.[0]?.description, 'Look up a customer by id or by email.');
  assert.deepEqual(summarizePins('crm'), []);
  run.child.kill();
});
