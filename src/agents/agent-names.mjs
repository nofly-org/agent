const INSTALLER_KEY = { 'claude-code': 'claude', factory: 'droid' };

export function agentKey(name) {
  const typed = String(name ?? '').trim().toLowerCase();
  return Object.hasOwn(INSTALLER_KEY, typed) ? INSTALLER_KEY[typed] : typed;
}

export function requestedAgents(value, isKnown) {
  const keys = [];
  const unknown = [];
  for (const typed of String(value).toLowerCase().split(',').map((s) => s.trim()).filter(Boolean)) {
    const key = agentKey(typed);
    if (key !== 'all' && !isKnown(key)) unknown.push(typed);
    else if (!keys.includes(key)) keys.push(key);
  }
  return { keys, unknown, all: keys.includes('all') };
}
