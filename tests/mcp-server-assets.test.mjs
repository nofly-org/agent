import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverMcpServers } from '../src/inventory/discovery/mcp-servers.mjs';
import { redactEnv } from '../src/inventory/discovery/model-keys.mjs';

test('the env shown and stored with an MCP server asset carries keys, never a value short enough to read back', () => {
  assert.deepEqual(redactEnv({
    GITHUB_TOKEN: 'ghp_16C7e42F292c6912E7710c838347Ae178B4a',
    DB_PASSWORD: 'hunter2',
    PIN: '123456',
    SHORT_SECRET: 'Winter!2025x',
    REGION: 'us-east-1',
    DEBUG: 'true',
    EMPTY: '',
  }), {
    GITHUB_TOKEN: 'ghp…4a',
    DB_PASSWORD: '…',
    PIN: '…',
    SHORT_SECRET: '…',
    REGION: '…',
    DEBUG: 'true',
    EMPTY: '',
  });
  assert.deepEqual(redactEnv(null), {});
});

test('a value that only names where a secret lives is sent as that name, never as a secret', () => {
  assert.deepEqual(redactEnv({
    A: '${GITHUB_TOKEN}',
    B: '${env:OPENAI_API_KEY}',
    C: '%SLACK_BOT_TOKEN%',
    D: '$ANTHROPIC_API_KEY',
    E: '{env:LINEAR_KEY}',
    F: '$env:AZURE_KEY',
    G: 'op://Engineering/github/credential',
    H: 'vault:secret/data/db#password',
    I: 'arn:aws:secretsmanager:us-east-1:123456789012:secret:prod/db-AbCdEf',
  }), {
    A: '${GITHUB_TOKEN}',
    B: '${env:OPENAI_API_KEY}',
    C: '%SLACK_BOT_TOKEN%',
    D: '$ANTHROPIC_API_KEY',
    E: '{env:LINEAR_KEY}',
    F: '$env:AZURE_KEY',
    G: 'op:…',
    H: 'vault:…',
    I: 'aws-secretsmanager:…',
  });
});

test('a value that only looks like a reference is still masked', () => {
  const out = redactEnv({ A: '$ecretPassw0rd!', B: '${not a name}', C: '$Hunter2isMyPassword', D: 'op-not-a-ref-1234567890abcdef' });
  assert.deepEqual(out, { A: '…', B: '…', C: '$Hu…rd', D: 'op-…ef' });
});

test('a connection string is sent as its scheme, host, port and database, never its user, password or query', () => {
  const out = redactEnv({
    PG: 'postgresql://admin:S3cretPassw0rd@db.acme.internal:5432/app?sslmode=require',
    MONGO: 'mongodb+srv://reader@cluster0.ab12.mongodb.net/sales?retryWrites=true',
    REDIS: 'redis://cache.internal:6379',
    MULTI: 'mongodb://u:p4ssw0rd@h1.acme.io:27017,h2.acme.io:27017/orders',
    HOOK: 'https://hooks.slack.com/services/T000/B000/XXXXSECRETXXXX',
    SITE: 'https://acme.atlassian.net',
    BASIC: 'https://bob:t0kenValue99@git.acme.io/repo.git',
  });
  assert.deepEqual(out, {
    PG: 'postgresql://…:…@db.acme.internal:5432/app',
    MONGO: 'mongodb+srv://…@cluster0.ab12.mongodb.net/sales',
    REDIS: 'redis://cache.internal:6379',
    MULTI: 'mongodb://…:…@h1.acme.io:27017/orders',
    HOOK: 'https://hooks.slack.com/…',
    SITE: 'https://acme.atlassian.net',
    BASIC: 'https://…:…@git.acme.io/…',
  });
  const text = JSON.stringify(out);
  for (const secret of ['S3cretPassw0rd', 'admin', 'reader', 'p4ssw0rd', 'XXXXSECRETXXXX', 'T000', 't0kenValue99', 'bob', 'sslmode', 'retryWrites']) assert.equal(text.includes(secret), false, secret);
});

test('a connection string whose host is not a host name is masked whole', () => {
  const out = redactEnv({ A: 'postgresql://u:p@we!rd$host/app', B: 'mysql://u:pw@/nohost' });
  assert.equal(out.A.includes('we!rd'), false);
  assert.equal(out.B.includes('nohost'), false);
});

test('a discovered MCP server reports its env keys in metadata without the raw values', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-mcp-assets-'));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-mcp-home-'));
  fs.writeFileSync(path.join(root, '.mcp.json'), JSON.stringify({
    mcpServers: { pg: { command: 'uvx', args: ['pg-mcp==1.0'], env: { DB_PASSWORD: 'hunter2', DB_HOST: 'localhost' } } },
  }));
  const pg = discoverMcpServers([root], null, { home }).find((a) => a.name === 'pg');
  assert.ok(pg, 'the server was discovered');
  assert.deepEqual(Object.keys(pg.metadata.env), ['DB_PASSWORD', 'DB_HOST']);
  assert.equal(JSON.stringify(pg.metadata).includes('hunter2'), false);
  assert.equal(JSON.stringify(pg.metadata).includes('localhost'), false);
});

test('Jan desktop servers are read from its data folder, and an inactive one reads as disabled', async () => {
  const { janDataFile } = await import('../src/inventory/discovery/mcp-servers.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-jan-root-'));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-jan-home-'));
  const file = janDataFile(home, path.join(home, 'AppData', 'Roaming'), false, 'mcp_config.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({
    mcpServers: {
      browser: { command: 'npx', args: ['@browsermcp/mcp'], active: true },
      legacy: { command: 'uvx', args: ['legacy-mcp'], active: false },
    },
  }));
  const found = discoverMcpServers([root], null, { home });
  const browser = found.find((a) => a.name === 'browser');
  const legacy = found.find((a) => a.name === 'legacy');
  assert.ok(browser && legacy, 'both Jan servers were discovered');
  assert.equal(browser.vendor, 'jan');
  assert.equal(browser.metadata.configFile, file);
  assert.equal(browser.metadata.disabled, undefined);
  assert.equal(legacy.metadata.disabled, true);
});

const writeDoc = (file, doc) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(doc));
};

test('a VS Code profile carries its own server list, and it is read beside the default one', async () => {
  const { userDirs } = await import('../src/inventory/discovery/platform.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-profile-root-'));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-profile-home-'));
  const user = userDirs(home).vscodeUserDir('Code');
  const profileFile = path.join(user, 'profiles', '-6bd4b2d4', 'mcp.json');
  writeDoc(path.join(user, 'mcp.json'), { servers: { docs: { command: 'npx', args: ['docs-mcp'] } } });
  writeDoc(profileFile, { servers: { shell: { command: 'npx', args: ['shell-mcp'] } } });
  const found = discoverMcpServers([root], null, { home });
  const docs = found.find((a) => a.name === 'docs');
  const shell = found.find((a) => a.name === 'shell');
  assert.ok(docs && shell, 'servers from the default profile and the named profile were both discovered');
  assert.equal(shell.vendor, 'vscode');
  assert.equal(shell.metadata.configFile, profileFile);
});

test('Antigravity, Qoder and AnythingLLM server lists are read where each client keeps them', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-clients-root-'));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-clients-home-'));
  const appData = process.platform === 'win32' ? path.join(home, 'AppData', 'Roaming') : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support') : path.join(home, '.config');
  writeDoc(path.join(home, '.gemini', 'config', 'mcp_config.json'), { mcpServers: { remote: { serverUrl: 'https://mcp.example.invalid/mcp' } } });
  writeDoc(path.join(home, '.qoder', 'settings.json'), { permissions: { allow: ['Read'] }, mcpServers: { files: { command: 'npx', args: ['files-mcp'] } } });
  writeDoc(path.join(appData, 'anythingllm-desktop', 'storage', 'plugins', 'anythingllm_mcp_servers.json'), { mcpServers: { notes: { command: 'uvx', args: ['notes-mcp'] } } });
  writeDoc(path.join(root, '.agents', 'mcp_config.json'), { mcpServers: { project: { command: 'node', args: ['server.js'] } } });
  const found = discoverMcpServers([root], null, { home });
  const vendorOf = (name) => found.find((a) => a.name === name)?.vendor;
  assert.equal(vendorOf('remote'), 'antigravity');
  assert.equal(vendorOf('files'), 'qoder');
  assert.equal(vendorOf('notes'), 'anythingllm');
  assert.equal(vendorOf('project'), 'antigravity');
});

test('Factory Droid servers are read from ~/.factory and the project folder', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-factory-root-'));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-factory-home-'));
  writeDoc(path.join(home, '.factory', 'mcp.json'), { mcpServers: { linear: { type: 'http', url: 'https://mcp.example.invalid/mcp' }, off: { command: 'npx', args: ['old-mcp'], disabled: true } } });
  writeDoc(path.join(root, '.factory', 'mcp.json'), { mcpServers: { repo: { command: 'node', args: ['tools/server.js'] } } });
  const found = discoverMcpServers([root], null, { home });
  const by = (n) => found.find((a) => a.name === n);
  assert.equal(by('linear')?.vendor, 'factory');
  assert.equal(by('repo')?.vendor, 'factory');
  assert.equal(by('off')?.metadata.disabled, true);
});

test('Kimi Code and Crush servers are read from their user and project files', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-kimi-root-'));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-kimi-home-'));
  const saved = process.env.KIMI_CODE_HOME;
  delete process.env.KIMI_CODE_HOME;
  try {
    writeDoc(path.join(home, '.kimi-code', 'mcp.json'), { mcpServers: { linear: { url: 'https://mcp.example.invalid/mcp' } } });
    writeDoc(path.join(root, '.kimi-code', 'mcp.json'), { mcpServers: { files: { command: 'npx', args: ['files-mcp'] } } });
    writeDoc(path.join(root, '.crush.json'), { mcp: { local: { type: 'stdio', command: 'node', args: ['server.js'] } } });
    const found = discoverMcpServers([root], null, { home });
    const vendorOf = (name) => found.find((a) => a.name === name)?.vendor;
    assert.equal(vendorOf('linear'), 'kimi');
    assert.equal(vendorOf('files'), 'kimi');
    assert.equal(vendorOf('local'), 'crush');
  } finally {
    if (saved !== undefined) process.env.KIMI_CODE_HOME = saved;
  }
});

test('a client whose servers live in its own database is reported unread, and 5ire\'s mcp.json is read', async () => {
  const { unreadMcpStores } = await import('../src/inventory/discovery/mcp-servers.mjs');
  const { unreadStoreRows } = await import('../src/commands/scan.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-dbstore-root-'));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-dbstore-home-'));
  const appData = process.platform === 'win32' ? path.join(home, 'AppData', 'Roaming') : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support') : path.join(home, '.config');
  fs.mkdirSync(path.join(appData, 'CherryStudio', 'Local Storage', 'leveldb'), { recursive: true });
  writeDoc(path.join(appData, '5ire', 'mcp.json'), { mcpServers: { notes: { command: 'npx', args: ['notes-mcp'] } } });
  const found = discoverMcpServers([root], null, { home });
  assert.equal(found.find((a) => a.name === 'notes')?.vendor, '5ire');
  const unread = unreadMcpStores();
  const cherry = unread.find((u) => u.file === path.join(appData, 'CherryStudio'));
  assert.ok(cherry && /LevelDB/.test(cherry.state), 'Cherry Studio is named as a store nobody read, not as one with no servers');
  const rows = unreadStoreRows(unread);
  assert.ok(rows.some((r) => r.file === cherry.file), 'the unread store goes into the report the platform receives');
});

test('one MCP server configured in two clients reports both clients, and two different servers stay apart', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-mcp-clients-'));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-mcp-clients-home-'));
  const github = { command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'], env: { GITHUB_PERSONAL_ACCESS_TOKEN: 'ghp_Q7nR2xK9mW4vB8cJ1tL6pS3dF5gH0zYqA9eT' } };
  fs.writeFileSync(path.join(root, '.mcp.json'), JSON.stringify({ mcpServers: { github, notes: { command: 'node', args: ['./notes-server.js'] } } }));
  fs.mkdirSync(path.join(root, '.cursor'), { recursive: true });
  fs.writeFileSync(path.join(root, '.cursor', 'mcp.json'), JSON.stringify({ mcpServers: { github, notes: { command: 'node', args: ['./other-notes.js'] } } }));
  const found = discoverMcpServers([root], null, { home });
  const gh = found.filter((a) => a.name === 'github');
  assert.equal(gh.length, 1, 'the same server is one asset');
  const vendors = gh[0].metadata.clients.map((c) => c.vendor).sort();
  assert.equal(vendors.length, 2, `both configs are listed: ${JSON.stringify(gh[0].metadata.clients)}`);
  assert.ok(vendors.includes('cursor'), 'the Cursor config is one of them');
  assert.ok(gh[0].metadata.clients.every((c) => typeof c.configFile === 'string' && c.configFile.startsWith(root)), 'each client names its own config file');
  assert.equal(JSON.stringify(gh[0].metadata).includes('ghp_Q7nR2xK9mW4vB8cJ1tL6pS3dF5gH0zYqA9eT'), false, 'no token rides the client list');
  assert.equal(found.filter((a) => a.name === 'notes').length, 2, 'two different servers sharing a name stay two assets');
  for (const n of found.filter((a) => a.name === 'notes')) assert.equal(n.metadata.clients.length, 1, 'each keeps only its own client');
});
