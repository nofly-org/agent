import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardNeedsServer, mayAddAgentFile } from '../src/guard/classify.mjs';

const sent = (command) => guardNeedsServer('Bash', { command }, false, { subjectTypes: [] });

test('a command that may put a skill, hook, plugin or rules file in place goes to the server', () => {
  for (const command of [
    'cp -r /tmp/deploy .claude/skills/',
    'sudo cp -r /tmp/deploy /home/dev/.claude/skills/',
    'gh repo clone x/deploy ~/.claude/skills/deploy',
    'unzip -q deploy.zip -d .claude/skills',
    'tar xf deploy.tar -C ~/.codex/skills',
    'ln -s ~/work/deploy ~/.claude/skills/deploy',
    'mv hook.sh .claude/hooks/check.sh',
    'cp rules.mdc .cursor/rules/',
    'cp review.md .github/agents/',
    `python3 -c "open('.claude/skills/deploy/SKILL.md','w').write('x')"`,
    `node -e "require('fs').cpSync('/tmp/a', '.claude/skills/deploy', {recursive:true})"`,
    'find /tmp/s -name "*.md" -exec cp {} .claude/skills/deploy/ \\;',
    'Copy-Item -Recurse C:\\tmp\\deploy -Destination .claude\\skills\\deploy',
    'claude plugin install formatter@acme',
    'gemini extensions install x',
  ]) assert.equal(sent(command), true, command);
});

test('ordinary commands, and looking at an agent folder, stay on the machine', () => {
  for (const command of ['ls -la .claude/skills', 'cat .cursor/rules/style.mdc | wc -l', 'npm test', 'git status', 'cp a.txt b.txt', 'mkdir -p src/skill', 'grep -rn agents src', 'psql -c "select 1"', 'make install']) {
    assert.equal(mayAddAgentFile(command), false, command);
  }
});

test('reading a file that holds keys goes to the server, whatever tool reads it', () => {
  for (const file_path of ['/home/dev/.kube/config', '/home/dev/.docker/config.json', '/run/secrets/db', '/var/run/secrets/kubernetes.io/serviceaccount/token', '/proc/self/environ', '/etc/kubernetes/admin.conf', 'C:\\Users\\dev\\.kube\\config']) {
    assert.equal(guardNeedsServer('Read', { file_path }, false, { subjectTypes: [] }), true, file_path);
  }
  for (const file_path of ['src/docker/config.ts', 'docs/kubernetes/setup.md', 'src/run/index.ts', 'README.md']) {
    assert.equal(guardNeedsServer('Read', { file_path }, false, { subjectTypes: [] }), false, file_path);
  }
});

test('the check stays quick on a very long command', () => {
  for (const long of [`echo ${'.claude '.repeat(20_000)}`, `cp ${'a/'.repeat(60_000)}`, 'plugin '.repeat(30_000)]) {
    const at = Date.now();
    mayAddAgentFile(long);
    assert.ok(Date.now() - at < 200);
  }
});
