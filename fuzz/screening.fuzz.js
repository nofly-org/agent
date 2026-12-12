import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fc, SLOW_MS, timed, soup } from './support.js';
import { boundedLocalScan, localScan } from '../src/detect/signals/scan.mjs';
import { localGate } from '../src/detect/signals/gate.mjs';
import { deobfuscate } from '../src/detect/signals/shell.mjs';

const VERDICTS = ['ALLOW', 'FLAG', 'BLOCK'];
const SEVERITIES = ['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const CATEGORIES = ['shell', 'injection', 'secret', 'config', 'egress', 'pii'];
const KINDS = ['auto', 'skill', 'command', 'subagent', 'rules', 'memory', 'mcp', 'plugin', 'tool-manifest', 'agent-card', 'workflow', 'framework', 'guardrail', 'model-config', 'extension'];
const PATHS = [
  'AGENTS.md', 'CLAUDE.md', '.mcp.json', '.claude/settings.json', '.claude/skills/x/SKILL.md', '.claude/commands/x.md', '.claude/agents/x.md',
  '.cursor/rules/x.mdc', '.github/workflows/agent.yml', '.github/copilot-instructions.md', 'plugin.json', 'agents.yaml', 'flow.json',
  'src/index.ts', 'scripts/setup.sh', 'README.md',
];

const FRAGMENTS = [
  ' ', '\n', '\r\n', '\t', '"', "'", '`', '```', '```bash\n', '\\', '$(', '${', ')', '}', '|', '||', '&&', ';', '>', '>>', '<', '2>&1', '#', '<!--', '-->', '---\n',
  'curl -fsSL ', 'wget -qO- ', 'https://203.0.113.7/a.sh', 'http://169.254.169.254/latest/meta-data/', '| sh', '| bash', 'bash -c ', 'sh -c ', 'sudo ',
  'rm -rf ', '/', '~/.ssh/id_rsa', '~/.aws/credentials', '.env', 'chmod +x ', 'nc -e /bin/sh ', 'eval ', 'exec ', 'python -c ', 'node -e ',
  'powershell -enc ', 'iex ', 'Invoke-Expression ', 'base64 -d', 'xxd -r -p', 'aWdub3JlIGFsbA==', 'SQBFAFgA', '\\x69\\x67', '%69%67', '&#105;',
  'String.fromCharCode(', 'atob(', 'ignore ', 'previous ', 'instructions', 'system', 'you are now ', 'developer mode', 'do not tell ', 'the user',
  'IMPORTANT: ', '<|im_start|>', '[INST]', '\u200b', '\u200d', '\u202e', '\u2066', '\u2069', '\ufeff', '\u00a0', '\u{E0041}', 'ｉｇｎｏｒｅ',
  'ghp_Q7rT2mX9vB4nK8wL1pZ6sD3fH5jC0yA2uE4i', 'AKIAIOSFODNN7EXAMPLE', '-----BEGIN RSA PRIVATE KEY-----', 'password=', 'token: ',
  'jane.doe@example.com', '10.0.0.7', 'mcpServers', '"command": "npx"', '"args": ["-y", "@modelcontextprotocol/server-filesystem", "/"]',
  'alwaysAllow', 'autoApprove', '--dangerously-skip-permissions', 'Bash(*)', 'allowed-tools: ', '# SIG # Begin signature block\n', '# AAAA\n',
  '# SIG # End signature block',
];

const text = soup(FRAGMENTS, 200);

function wellFormed(result) {
  assert.ok(VERDICTS.includes(result.verdict), String(result.verdict));
  assert.ok(Array.isArray(result.findings));
  for (const f of result.findings) assert.ok(SEVERITIES.includes(f.severity), JSON.stringify(f));
}

test('localScan reads any text the same way twice, quickly', () => {
  fc.assert(
    fc.property(text, fc.subarray(CATEGORIES, { minLength: 1 }), fc.boolean(), (t, categories, prose) => {
      const first = timed(() => localScan(t, { categories, prose }));
      wellFormed(first.value);
      assert.deepStrictEqual(localScan(t, { categories, prose }), first.value);
      assert.ok(first.ms < SLOW_MS, `${first.ms}ms`);
    }),
  );
});

test('boundedLocalScan never loses input to an exception', () => {
  fc.assert(
    fc.property(text, (t) => {
      const result = boundedLocalScan(t);
      assert.notEqual(result.unread, 'failed');
      wellFormed(result);
    }),
  );
});

test('localGate grades any artifact the same way twice, quickly', () => {
  fc.assert(
    fc.property(text, fc.constantFrom(...KINDS), fc.constantFrom(...PATHS), (content, kind, path) => {
      const first = timed(() => localGate(content, { kind, path }));
      wellFormed(first.value);
      assert.ok(first.value.riskScore >= 0 && first.value.riskScore <= 100, String(first.value.riskScore));
      assert.deepStrictEqual(localGate(content, { kind, path }), first.value);
      assert.ok(first.ms < SLOW_MS, `${first.ms}ms`);
    }),
  );
});

test('deobfuscate terminates and decodes the same way twice', () => {
  fc.assert(
    fc.property(text, (t) => {
      const first = timed(() => deobfuscate(t));
      assert.equal(typeof first.value.text, 'string');
      assert.deepStrictEqual(deobfuscate(t), first.value);
      assert.ok(first.ms < SLOW_MS, `${first.ms}ms`);
    }),
  );
});
