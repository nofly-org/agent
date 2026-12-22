const MAX_NAME_LENGTH = 300;

const text = (value) => (typeof value === 'string' && value.length <= MAX_NAME_LENGTH ? value.trim() : '');

export function createTally({ since, now, budget }) {
  const sessions = new Map();
  const counted = new Set();
  const rows = new Map();

  function session(id, at) {
    const t = Math.min(at, now);
    if (typeof id === 'string' && id && t >= since) sessions.set(id, Math.max(t, sessions.get(id) ?? 0));
  }

  function use(kind, ref, { id, at, cwd } = {}) {
    const row = {
      kind,
      full: text(ref.full),
      server: text(ref.server),
      tool: text(ref.tool),
      name: text(ref.name),
      plugin: text(ref.plugin),
      cwd: typeof cwd === 'string' ? cwd : '',
    };
    if (!row.full && !row.server && !row.name) return;
    if (!Number.isFinite(at)) {
      budget.miss('undated');
      return;
    }
    if (id) {
      const key = `${kind}\0${id}`;
      if (counted.has(key)) return;
      counted.add(key);
    }
    const t = Math.min(at, now);
    const key = Object.values(row).join('\0');
    const known = rows.get(key);
    if (known) {
      known.calls += t >= since ? 1 : 0;
      known.lastAt = Math.max(known.lastAt, t);
    } else if (rows.size < budget.limits.names) {
      rows.set(key, { ...row, calls: t >= since ? 1 : 0, lastAt: t });
    } else {
      budget.miss('name-cap');
    }
  }

  return {
    session,
    use,
    rows: () => [...rows.values()],
    sessions: () => sessions.size,
    lastSession: () => [...sessions.values()].reduce((a, b) => Math.max(a, b), 0) || null,
  };
}
