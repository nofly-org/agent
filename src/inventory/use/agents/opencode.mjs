import fs from 'node:fs';
import path from 'node:path';
import { loadSqlite, openCopy } from '../../vscode-state.mjs';
import { agentDirs } from './shared.mjs';

const MAX_ROWS = 200_000;
const PART = (field) => `CASE WHEN json_valid(p.data) THEN json_extract(p.data, '$.${field}') END`;

const SESSIONS = `SELECT s.id AS id, s.parent_id AS parent, s.directory AS directory, max(m.time_created) AS at
  FROM message m JOIN session s ON s.id = m.session_id WHERE m.time_created >= ? GROUP BY s.id LIMIT ${MAX_ROWS}`;

const CALLS = `SELECT p.session_id AS session, p.time_created AS at, ${PART('callID')} AS id, ${PART('tool')} AS tool,
  CASE ${PART('tool')} WHEN 'skill' THEN ${PART('state.input.name')} WHEN 'task' THEN ${PART('state.input.subagent_type')} END AS target
  FROM part p WHERE p.time_created >= ? AND ${PART('type')} = 'tool' ORDER BY p.time_created DESC LIMIT ${MAX_ROWS}`;

const KINDS = { skill: 'skill', task: 'subagent' };

function sizeWithLog(file) {
  return [file, `${file}-wal`].reduce((n, f) => n + (fs.existsSync(f) ? fs.statSync(f).size : 0), 0);
}

export const opencode = {
  vendor: 'opencode',
  counts: { server: 'all', skill: 'all', subagent: 'all' },
  places(ctx) {
    const set = ctx.own ? String(ctx.env.OPENCODE_DB ?? '').trim() : '';
    const dirs = agentDirs(ctx, 'XDG_DATA_HOME', path.join('.local', 'share', 'opencode'), 'opencode');
    return [
      ...dirs.map((dir) => ({ dir, depth: 0, anyAge: true, wanted: (_, name) => /^opencode(?:-[\w.-]+)?\.db$/.test(name) })),
      ...(path.isAbsolute(set) ? [{ dir: path.dirname(set), depth: 0, anyAge: true, wanted: (file) => file === path.resolve(set) }] : []),
    ];
  },
  read(file, { budget, tally, since }) {
    const lib = loadSqlite();
    if (!lib?.DatabaseSync) {
      budget.miss('no-sqlite');
      return;
    }
    let db;
    let copied;
    try {
      const size = sizeWithLog(file);
      if (size > budget.limits.dbBytes) throw new Error('too large to copy');
      if (!budget.takeBytes(size)) return;
      copied = openCopy(file);
      db = new lib.DatabaseSync(copied.copy, { readOnly: true });
      const folders = new Map();
      for (const row of db.prepare(SESSIONS).all(since)) {
        folders.set(row.id, row.directory);
        if (!row.parent) tally.session(row.id, Number(row.at));
      }
      const calls = db.prepare(CALLS).all(since);
      if (calls.length >= MAX_ROWS) budget.miss('name-cap');
      for (const { session, at, id, tool, target } of calls) {
        const when = { id, at: Number(at), cwd: folders.get(session) };
        if (KINDS[tool]) tally.use(KINDS[tool], { name: target }, when);
        else if (/._./.test(tool ?? '')) tally.use('server', { full: tool }, when);
      }
    } catch {
      budget.miss('file-unread');
    } finally {
      db?.close();
      copied?.cleanup();
    }
  },
};
