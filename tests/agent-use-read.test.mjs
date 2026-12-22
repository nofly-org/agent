import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { USE_LIMITS } from '../src/inventory/use/budget.mjs';
import { readAgentUse } from '../src/inventory/use/read.mjs';
import { DAY, PRIVATE, claude, cline, codex, copilot, gemini, jsonl, kimi, opencodeDb, qwen, sqliteHere, write } from './helpers/agent-history.mjs';

const now = Date.now();
const at = (daysAgo) => now - daysAgo * DAY;
const tempHome = (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-use-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  return home;
};
const readings = (home, opts = {}) => readAgentUse({ home, now, env: {}, ...opts });
const calls = (reading, kind) => Object.fromEntries(reading.rows.filter((r) => r.kind === kind).map((r) => [[r.server || r.full || r.name, r.server ? r.tool : ''].filter(Boolean).join('/'), r.calls]));

test('Claude Code: servers, skills, subagents and typed commands are counted from its own history', (t) => {
  const home = tempHome(t);
  write(claude.file(home), jsonl([
    claude.prompt(at(3)),
    claude.call(at(3), 'mcp__github__create_issue'),
    claude.call(at(2), 'mcp__github__create_issue'),
    claude.call(at(2), 'mcp__github__list_repos'),
    claude.call(at(2), 'Skill', { skill: 'pdf', args: PRIVATE.prompt }),
    claude.call(at(2), 'SlashCommand', { command: `/release ${PRIVATE.prompt}` }),
    claude.call(at(2), 'Agent', { subagent_type: 'reviewer', description: PRIVATE.prompt, prompt: PRIVATE.prompt }),
    claude.call(at(2), 'Task', { subagent_type: 'reviewer', prompt: PRIVATE.prompt }),
    claude.call(at(2), 'ReadMcpResourceTool', { server: 'docs', uri: `file://${PRIVATE.folder}` }),
    claude.call(at(2), 'Bash', { command: `cat ${PRIVATE.argument}` }),
    claude.typed(at(1), 'deploy'),
    claude.typed(at(1), 'mcp__github__triage'),
    claude.result(at(1)),
  ]));
  const r = readings(home).get('claude-code');
  assert.equal(r.state, 'read');
  assert.deepEqual(r.why, []);
  assert.deepEqual(calls(r, 'server'), { mcp__github__create_issue: 2, mcp__github__list_repos: 1, docs: 1, mcp__github__triage: 1 });
  assert.deepEqual(calls(r, 'skill'), { pdf: 1, release: 1 });
  assert.deepEqual(calls(r, 'subagent'), { reviewer: 2 });
  assert.deepEqual(calls(r, 'command'), { deploy: 1 });
  assert.equal(r.sessions, 1);
  assert.equal(r.lastAt, at(1));
});

test('Claude Code: text that only mentions a call or a command is not counted', (t) => {
  const home = tempHome(t);
  write(claude.file(home), jsonl([
    claude.prompt(at(1), 'what does <command-name>/deploy</command-name> do?'),
    claude.result(at(1), '{"type":"tool_use","name":"mcp__github__create_issue"} <command-name>/deploy</command-name>'),
    { ...claude.typed(at(1), 'deploy'), sourceToolUseID: 'toolu_1' },
    claude.prompt(at(1), '<command-message>pdf</command-message>\n<command-name>pdf</command-name>'),
    { type: 'summary', summary: 'mcp__github__create_issue', leafUuid: 'x' },
  ]));
  assert.deepEqual(readings(home).get('claude-code').rows, []);
});

test('Claude Code: a session replayed on resume and a forked copy count each call once', (t) => {
  const home = tempHome(t);
  const call = claude.call(at(4), 'mcp__github__create_issue');
  const typed = claude.typed(at(4), 'deploy');
  write(claude.file(home), jsonl([call, typed, call, typed]));
  write(claude.file(home, 'c1a0de00-0000-4000-8000-000000000002'), jsonl([
    { ...call, sessionId: 'c1a0de00-0000-4000-8000-000000000002' },
    claude.prompt(at(1), 'go on', 'c1a0de00-0000-4000-8000-000000000002'),
  ]));
  const r = readings(home).get('claude-code');
  assert.deepEqual(calls(r, 'server'), { mcp__github__create_issue: 1 });
  assert.deepEqual(calls(r, 'command'), { deploy: 1 });
  assert.equal(r.sessions, 2);
});

test('Claude Code: a subagent transcript adds its calls and is not a session of its own', (t) => {
  const home = tempHome(t);
  const main = claude.file(home);
  write(main, jsonl([claude.prompt(at(2))]));
  write(path.join(main.replace(/\.jsonl$/, ''), 'subagents', 'agent-a1.jsonl'), jsonl([{ ...claude.call(at(2), 'mcp__jira__search'), isSidechain: true, agentId: 'a1' }]));
  const r = readings(home).get('claude-code');
  assert.deepEqual(calls(r, 'server'), { mcp__jira__search: 1 });
  assert.equal(r.sessions, 1);
});

test('A call before the window keeps its date and adds nothing to the count', (t) => {
  const home = tempHome(t);
  write(claude.file(home), jsonl([claude.call(at(45), 'mcp__github__create_issue'), claude.call(at(44), 'mcp__github__create_issue'), claude.prompt(at(2))]));
  const r = readings(home).get('claude-code');
  assert.deepEqual(r.rows.map((x) => [x.calls, x.lastAt]), [[0, at(44)]]);
  assert.equal(r.sessions, 1);
});

test('Codex: the name in the config wins over the rewritten one, and each call counts once', (t) => {
  const home = tempHome(t);
  write(codex.file(home), jsonl([
    codex.meta(at(3)),
    codex.asked(at(3), 'mcp__my_docs__search', 'call_1'),
    codex.ended(at(3), 'my.docs', 'search', 'call_1'),
    codex.asked(at(3), 'fetch', 'call_2', { namespace: 'mcp__my_docs' }),
    codex.completed(at(3), 'my.docs', 'fetch', 'call_2'),
    codex.asked(at(2), 'mcp__linear__list_issues', 'call_3'),
    codex.asked(at(2), 'exec_command', 'call_4'),
    codex.said(at(2), `<skill>\n<name>pdf</name>\n<path>${PRIVATE.folder}/SKILL.md</path>\n${PRIVATE.prompt}\n</skill>`),
    codex.said(at(2), `about <skill><name>other</name>`),
  ]));
  const child = codex.meta(at(2), { id: '0199c0de-0000-7000-8000-000000000002', parent_thread_id: '0199c0de-0000-7000-8000-000000000001', agent_role: 'explorer' });
  write(codex.file(home, 'rollout-2026-12-20T11-00-00-0199c0de-0000-7000-8000-000000000002.jsonl', 'archived_sessions'), jsonl([child, codex.ended(at(2), 'linear', 'get_issue', 'call_9')]));
  const r = readings(home).get('codex');
  assert.equal(r.state, 'read');
  assert.deepEqual(calls(r, 'server'), { 'my.docs/search': 1, 'my.docs/fetch': 1, mcp__linear__list_issues: 1, 'linear/get_issue': 1 });
  assert.deepEqual(calls(r, 'skill'), { pdf: 1 });
  assert.deepEqual(calls(r, 'subagent'), { explorer: 1 });
  assert.equal(r.sessions, 1);
});

test('Codex: a compressed session is read where Node can, and is a gap where it cannot', { skip: typeof zlib.zstdCompressSync !== 'function' && 'this Node has no zstd' }, async (t) => {
  const home = tempHome(t);
  const body = Buffer.from(jsonl([codex.meta(at(9)), codex.ended(at(9), 'linear', 'get_issue', 'call_1')]));
  const file = write(codex.file(home, 'rollout-2026-12-12T10-00-00-0199c0de-0000-7000-8000-000000000003.jsonl.zst'), zlib.zstdCompressSync(body));
  const r = readings(home).get('codex');
  assert.equal(r.state, 'read');
  assert.deepEqual(calls(r, 'server'), { 'linear/get_issue': 1 });
  const { readPackedRecords } = await import('../src/inventory/use/files.mjs');
  const { createBudget } = await import('../src/inventory/use/budget.mjs');
  const budget = createBudget();
  readPackedRecords(file, budget, [], () => assert.fail('nothing to read'), null);
  assert.deepEqual([...budget.short], ['packed']);
});

test('Gemini CLI: servers, skills and agents, from both file formats', (t) => {
  const home = tempHome(t);
  const long = 'a server name with spaces that is far too long for one tool name';
  write(gemini.file(home), jsonl([
    gemini.meta(at(3)),
    gemini.message(at(3), [gemini.mcp('github', 'create_issue'), gemini.mcp(long, 'search'), { name: 'run_shell_command' }]),
    gemini.message(at(2), [{ name: 'activate_skill', args: { name: 'pdf' } }, { name: 'invoke_agent', args: { agent_name: 'reviewer', prompt: PRIVATE.prompt } }]),
  ]));
  const held = gemini.message(at(5), [gemini.mcp('github', 'list_repos')]);
  write(gemini.file(home, 'session-2026-12-17T10-00-g0000002.json'), JSON.stringify({ ...gemini.meta(at(5), 'main', 'g0000000-0000-4000-8000-000000000002'), messages: [held] }));
  write(gemini.file(home, path.join('g0000000-0000-4000-8000-000000000001', 'sub1.jsonl')), jsonl([gemini.meta(at(2), 'subagent', 'sub1'), gemini.message(at(2), [gemini.mcp('github', 'search')])]));
  const r = readings(home).get('gemini');
  assert.equal(r.state, 'read');
  assert.deepEqual(calls(r, 'server'), { 'github/create_issue': 1, [`${long}/search`]: 1, 'github/list_repos': 1, 'github/search': 1 });
  assert.deepEqual(calls(r, 'skill'), { pdf: 1 });
  assert.deepEqual(calls(r, 'subagent'), { reviewer: 1 });
  assert.equal(r.sessions, 2);
});

test('Gemini CLI: messages written again in a $set are counted once', (t) => {
  const home = tempHome(t);
  const message = gemini.message(at(3), [gemini.mcp('github', 'create_issue')]);
  write(gemini.file(home), jsonl([gemini.meta(at(3)), message, { $set: { messages: [message], lastUpdated: new Date(at(1)).toISOString() } }]));
  assert.deepEqual(calls(readings(home).get('gemini'), 'server'), { 'github/create_issue': 1 });
});

test('Qwen Code: servers, skills, subagents and typed commands', (t) => {
  const home = tempHome(t);
  write(qwen.file(home), jsonl([
    qwen.call(at(3), 'mcp__github__create_issue'),
    qwen.call(at(3), 'skill', { skill: 'pdf' }),
    qwen.call(at(3), 'agent', { subagent_type: 'reviewer', prompt: PRIVATE.prompt }),
    qwen.typed(at(2), 'deploy'),
    qwen.typed(at(2), 'deploy', 'result'),
  ]));
  const r = readings(home).get('qwen-code');
  assert.equal(r.state, 'read');
  assert.deepEqual([calls(r, 'server'), calls(r, 'skill'), calls(r, 'subagent'), calls(r, 'command'), r.sessions], [{ mcp__github__create_issue: 1 }, { pdf: 1 }, { reviewer: 1 }, { deploy: 1 }, 1]);
});

test('GitHub Copilot CLI: configured servers, never its own built-in one', (t) => {
  const home = tempHome(t);
  write(copilot.file(home), jsonl([
    copilot.start(at(2)),
    copilot.call(at(2), 'linear', 'list_issues'),
    copilot.call(at(2), 'Linear Display', 'get_issue', { mcpConfigServerName: 'linear' }),
    copilot.call(at(2), 'github-mcp-server', 'search_code', { mcpConfigSource: 'builtin' }),
    copilot.event(at(2), 'tool.execution_start', { toolCallId: 'c9', toolName: 'bash', arguments: { command: PRIVATE.argument } }),
    copilot.event(at(1), 'skill.invoked', { name: 'pdf', path: `${PRIVATE.folder}/SKILL.md`, content: PRIVATE.prompt, trigger: 'agent-invoked' }),
    copilot.event(at(1), 'subagent.started', { toolCallId: 'c10', agentName: 'reviewer', agentDisplayName: 'Reviewer', agentDescription: PRIVATE.prompt }),
  ]));
  const r = readings(home).get('copilot');
  assert.deepEqual([calls(r, 'server'), calls(r, 'skill'), calls(r, 'subagent'), r.sessions, r.state], [{ 'linear/list_issues': 1, 'linear/get_issue': 1 }, { pdf: 1 }, { reviewer: 1 }, 1, 'read']);
});

test('Cline: one document per session, a subagent file is not a session', (t) => {
  const home = tempHome(t);
  write(cline.file(home), cline.doc([cline.call(at(2), 'github__create_issue'), cline.call(at(2), 'skills', { skill: 'pdf' }), cline.call(at(2), 'read_files')]));
  write(cline.file(home, 'l0000000__sub'), cline.doc([cline.call(at(1), 'github__search')], { agent: 'subagent', sessionId: 'l0000000__sub' }));
  const r = readings(home).get('cline');
  assert.deepEqual([calls(r, 'server'), calls(r, 'skill'), r.sessions], [{ github__create_issue: 1, github__search: 1 }, { pdf: 1 }, 1]);
});

test('Kimi Code: calls from every agent of a session, one session', (t) => {
  const home = tempHome(t);
  write(kimi.file(home), jsonl([kimi.meta(at(3)), kimi.call(at(3), 'mcp__github__create_issue'), kimi.call(at(3), 'Skill', { skill: 'pdf' }), kimi.call(at(3), 'Agent', { subagent_type: 'reviewer' })]));
  write(kimi.file(home, 'agent-2'), jsonl([kimi.meta(at(2)), kimi.call(at(2), 'mcp__github__search')]));
  const r = readings(home).get('kimi');
  assert.deepEqual([calls(r, 'server'), calls(r, 'skill'), calls(r, 'subagent'), r.sessions], [{ mcp__github__create_issue: 1, mcp__github__search: 1 }, { pdf: 1 }, { reviewer: 1 }, 1]);
});

test('OpenCode: its database is read from a copy, and an old or broken row is not a call', { skip: !sqliteHere() && 'this Node has no node:sqlite' }, (t) => {
  const home = tempHome(t);
  const file = opencodeDb(home, {
    sessions: [{ id: 'ses_1', at: at(2) }, { id: 'ses_2', parent: 'ses_1', at: at(1) }, { id: 'ses_old', at: at(50) }],
    parts: [
      { session: 'ses_1', at: at(2), tool: 'github_create_issue' },
      { session: 'ses_2', at: at(1), tool: 'github_create_issue' },
      { session: 'ses_1', at: at(2), tool: 'skill', input: { name: 'pdf' } },
      { session: 'ses_1', at: at(2), tool: 'task', input: { subagent_type: 'reviewer', prompt: PRIVATE.prompt } },
      { session: 'ses_1', at: at(2), tool: 'bash' },
      { session: 'ses_old', at: at(50), tool: 'github_create_issue' },
      { session: 'ses_1', at: at(2), data: { type: 'text', text: PRIVATE.prompt } },
      { session: 'ses_1', at: at(2), data: '{"type":"tool","tool":"github_' },
    ],
  });
  const before = fs.readdirSync(path.dirname(file));
  const r = readings(home).get('opencode');
  assert.equal(r.state, 'read');
  assert.deepEqual([calls(r, 'server'), calls(r, 'skill'), calls(r, 'subagent'), r.sessions], [{ github_create_issue: 2 }, { pdf: 1 }, { reviewer: 1 }, 1]);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), before);
});

test('No history is unread, never zero, and only old history is a full reading of nothing', (t) => {
  const home = tempHome(t);
  for (const r of readings(home).values()) assert.deepEqual([r.state, r.why], ['unread', ['none-found']], r.vendor);
  fs.mkdirSync(path.join(home, '.claude', 'projects', '-work'), { recursive: true });
  assert.deepEqual(readings(home).get('claude-code').why, ['none-found']);
  write(claude.file(home), jsonl([claude.call(at(60), 'mcp__github__create_issue')]), at(60));
  const r = readings(home).get('claude-code');
  assert.deepEqual([r.state, r.sessions, r.rows.length], ['read', 0, 0]);
});

test('A folder that cannot be opened is unread', { skip: process.platform === 'win32' && 'making a link needs a privilege on Windows' }, (t) => {
  const home = tempHome(t);
  fs.mkdirSync(path.join(home, '.claude'));
  fs.symlinkSync('projects', path.join(home, '.claude', 'projects'));
  const r = readings(home).get('claude-code');
  assert.deepEqual([r.state, r.why], ['unread', ['no-access']]);
});

test('A history folder reached through a link is read, and a link that loops ends', { skip: process.platform === 'win32' && 'making a link needs a privilege on Windows' }, (t) => {
  const home = tempHome(t);
  const moved = path.join(home, 'disk', 'project-a');
  write(path.join(moved, 's1.jsonl'), jsonl([claude.call(at(1), 'mcp__github__create_issue')]));
  fs.symlinkSync('.', path.join(moved, 'loop'));
  fs.symlinkSync('missing', path.join(moved, 'gone'));
  fs.mkdirSync(path.join(home, '.claude', 'projects'), { recursive: true });
  fs.symlinkSync(moved, path.join(home, '.claude', 'projects', 'project-a'));
  const r = readings(home).get('claude-code');
  assert.deepEqual([r.state, r.sessions, calls(r, 'server')], ['read', 1, { mcp__github__create_issue: 1 }]);
});

test('Every cap turns a full reading into a partial one, newest history first', (t) => {
  const home = tempHome(t);
  for (let i = 1; i <= 6; i++) write(claude.file(home, `s${i}`), jsonl([claude.call(at(i), `mcp__server${i}__go`, {}, `s${i}`)]), at(i));
  const limited = (limits) => readings(home, { limits: { ...USE_LIMITS, ...limits } }).get('claude-code');
  const some = limited({ files: 2 });
  assert.deepEqual([some.state, some.why, some.rows.map((r) => r.full)], ['partial', ['file-cap'], ['mcp__server1__go', 'mcp__server2__go']]);
  assert.deepEqual([limited({ entries: 3 }).why, limited({ entries: 3 }).state], [['file-cap'], 'partial']);
  assert.deepEqual([limited({ bytes: 700 }).why, limited({ bytes: 700 }).state], [['byte-cap'], 'partial']);
  assert.deepEqual([limited({ names: 1 }).why, limited({ names: 1 }).rows.length], [['name-cap'], 1]);
  const late = readings(home, { deadline: Date.now() - 1 }).get('claude-code');
  assert.deepEqual([late.state, late.why], ['unread', ['time-cap']]);
});

test('A line too long to hold, a damaged line and a call with no date are gaps, an unfinished last line is not', (t) => {
  const home = tempHome(t);
  const good = claude.call(at(1), 'mcp__github__create_issue');
  const long = claude.call(at(1), 'mcp__github__upload', { body: 'x'.repeat(5000) });
  const read = (text, limits = {}) => {
    write(claude.file(home), text);
    return readings(home, { limits: { ...USE_LIMITS, ...limits } }).get('claude-code');
  };
  assert.deepEqual(read(jsonl([long, good]), { lineBytes: 2000 }).why, ['file-unread']);
  assert.deepEqual(calls(read(jsonl([long, good]), { lineBytes: 2000 }), 'server'), { mcp__github__create_issue: 1 });
  assert.deepEqual(read(`${JSON.stringify(good).slice(0, 600)}\n${JSON.stringify(good)}\n`).why, ['file-unread']);
  assert.equal(read(`${JSON.stringify(good)}\n${JSON.stringify(good).slice(0, 600)}`).state, 'read');
  assert.deepEqual(read(jsonl([{ ...good, timestamp: 'yesterday' }])).why, ['undated']);
});

test('A line split across two reads is put back together', (t) => {
  const home = tempHome(t);
  const filler = Array.from({ length: 1500 }, () => claude.prompt(at(2), 'y'.repeat(3600)));
  write(claude.file(home), jsonl([claude.call(at(2), 'mcp__github__first'), ...filler, claude.call(at(1), 'mcp__github__last')]));
  assert.ok(fs.statSync(claude.file(home)).size > 5 * 1024 * 1024);
  const r = readings(home).get('claude-code');
  assert.deepEqual([r.state, calls(r, 'server')], ['read', { mcp__github__first: 1, mcp__github__last: 1 }]);
});

test('History an agent deletes early or is told not to keep is never a full reading', (t) => {
  const cases = [
    ['claude-code', ['.claude', 'settings.json'], { cleanupPeriodDays: 7 }, 'short-retention'],
    ['claude-code', ['.claude', 'settings.json'], { env: { CLAUDE_CODE_SKIP_PROMPT_HISTORY: '1' } }, 'recording-off'],
    ['claude-code', ['.claude', 'settings.json'], { cleanupPeriodDays: 90 }, null],
    ['gemini', ['.gemini', 'settings.json'], { general: { sessionRetention: { enabled: true, maxAge: '7d' } } }, 'short-retention'],
    ['gemini', ['.gemini', 'settings.json'], { general: { sessionRetention: { maxCount: 5 } } }, 'short-retention'],
    ['gemini', ['.gemini', 'settings.json'], { general: { sessionRetention: { enabled: false, maxAge: '7d' } } }, null],
    ['gemini', ['.gemini', 'settings.json'], { general: { sessionRetention: { enabled: true, maxAge: '30d' } } }, null],
    ['qwen-code', ['.qwen', 'settings.json'], { general: { chatRecording: false } }, 'recording-off'],
    ['qwen-code', ['.qwen', 'settings.json'], { advanced: { runtimeOutputDir: '.runtime' } }, 'other-folder'],
  ];
  for (const [vendor, file, settings, why] of cases) {
    const home = tempHome(t);
    write(claude.file(home), jsonl([claude.call(at(1), 'mcp__github__go')]));
    write(gemini.file(home), jsonl([gemini.meta(at(1)), gemini.message(at(1), [gemini.mcp('github', 'go')])]));
    write(qwen.file(home), jsonl([qwen.call(at(1), 'mcp__github__go')]));
    write(path.join(home, ...file), JSON.stringify(settings));
    const r = readings(home).get(vendor);
    assert.deepEqual([r.state, r.why], why ? ['partial', [why]] : ['read', []], JSON.stringify(settings));
  }
});

test('Records shaped to break the reader are skipped, not counted', (t) => {
  const home = tempHome(t);
  write(claude.file(home), jsonl([
    claude.call(at(1), { evil: 1 }), claude.call(at(1), 'Skill', { skill: { a: 1 } }), claude.call(at(1), 'Agent', null), claude.call(at(1), `mcp__${'x'.repeat(400)}__y`),
    { type: 'assistant', timestamp: new Date(at(1)).toISOString(), message: { content: [null, 7, { type: 'tool_use' }] } }, 5, null, 'text', [],
  ]));
  write(codex.file(home), jsonl([{ timestamp: 1, type: 'session_meta' }, codex.event(at(1), { type: 'mcp_tool_call_end', call_id: 'c' }), codex.event(at(1), { type: 'item_completed', item: null }), { type: 'event_msg' }]));
  write(gemini.file(home), jsonl([{ toolCalls: [null, 3] }, { toolCalls: 'x' }, { $set: { messages: [null] } }]));
  write(qwen.file(home), jsonl([{ message: { parts: [null, { functionCall: null }, { functionCall: { name: 3 } }] } }]));
  write(copilot.file(home), jsonl([{ type: 'tool.execution_start' }, { type: 'session.start', data: null }]));
  write(cline.file(home), JSON.stringify({ messages: [null, { content: [null] }, { content: 'x' }] }));
  write(kimi.file(home), jsonl([{ type: 'context.append_loop_event' }, { type: 'context.append_loop_event', event: { type: 'tool.call', name: 'Skill', argsRaw: '{' } }]));
  for (const r of readings(home).values()) assert.deepEqual(r.rows.filter((x) => x.calls), [], r.vendor);
});
