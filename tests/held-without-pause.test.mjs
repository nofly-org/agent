import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'nofly.mjs');
const EMIT = new URL('../src/guard/emit.mjs', import.meta.url).href;
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-held-'));
const HELD = 'Held for approval by NoFly: Deletes a table. Retry once it is approved.';

function run(args, env = {}, input = '') {
  const base = { ...process.env, USERPROFILE: home, HOME: home, NO_COLOR: '1' };
  for (const k of Object.keys(base)) if (k.startsWith('NOFLY_')) delete base[k];
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { env: { ...base, ...env }, cwd: home });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => done({ code, stdout, stderr }));
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

const ask = (agent) => run(['--input-type=module', '-e', `import { emitGuardAsk } from ${JSON.stringify(EMIT)}; emitGuardAsk(${JSON.stringify(agent)}, ${JSON.stringify(HELD)});`]);

async function backend(answer) {
  const seen = [];
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      seen.push(req.url);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(answer));
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}`, seen, close: () => new Promise((d) => server.close(d)) };
}

test('an agent that cannot pause a call refuses a held one, and says so', async () => {
  const names = { windsurf: 'Windsurf', kiro: 'Kiro', goose: 'Goose', kimi: 'Kimi Code', crush: 'Crush' };
  const answers = await Promise.all(Object.keys(names).map(ask));
  Object.values(names).forEach((name, i) => {
    assert.equal(answers[i].code, 2, `${name} let the held call run`);
    assert.ok(answers[i].stderr.startsWith(HELD), answers[i].stderr);
    assert.match(answers[i].stderr, new RegExp(`${name} cannot pause a tool call for approval, so NoFly refused it`));
  });
});

test('no agent answers a held call with silence', async () => {
  const agents = ['claude', 'codex', 'cursor', 'copilot', 'gemini', 'antigravity', 'cline', 'qwen-code', 'qoder', 'droid', 'augment', 'opencode', 'amp', 'an-agent-we-do-not-know'];
  const answers = await Promise.all(agents.map(ask));
  answers.forEach((a, i) => {
    assert.equal(a.code, 0, agents[i]);
    assert.ok(a.stdout.includes('Deletes a table'), `${agents[i]}: ${a.stdout}`);
  });
});

const COMMAND = JSON.stringify({ agent_action_name: 'pre_run_command', trajectory_id: 't1', tool_info: { command_line: 'git push --force origin main', cwd: home } });

for (const [what, answer, code] of [
  ['held for a person is refused', { decision: 'BLOCK', hold: { id: 'h1' }, reason: HELD }, 2],
  ['the server allowed runs', { decision: 'ALLOW', reason: 'Allowed by NoFly.' }, 0],
  ['the server only flagged runs', { decision: 'FLAG', reason: 'Flagged by NoFly - allowed but recorded.' }, 0],
]) {
  test(`on Windsurf, a command ${what}`, async () => {
    const server = await backend(answer);
    try {
      const out = await run([CLI, 'tool-guard', '--agent', 'windsurf'], { NOFLY_API_KEY: 'nfy_test_key_0000000000000000', NOFLY_URL: server.url }, COMMAND);
      assert.ok(server.seen.some((u) => u.includes('/gate/tool-call')), `the server was asked: ${server.seen.join(', ')}`);
      assert.equal(out.code, code, `${out.stdout} ${out.stderr}`);
    } finally {
      await server.close();
    }
  });
}
