const SUBAGENT_GRANT_KEYS = ['tools', 'allowed-tools', 'allowedTools', 'allowed_tools'];

export function deniedTools(fm             , g             )           {
  if (!fm) return [];
  return [...new Set(g.list(fm.disallowedTools ?? fm['disallowed-tools'] ?? fm.disallowed_tools).map(g.base).filter(Boolean))];
}

export function holdsShell(fm             , g             )          {
  if (deniedTools(fm, g).includes('bash')) return false;
  const key = fm ? SUBAGENT_GRANT_KEYS.find((k) => fm[k] !== undefined) : undefined;
  const grant = key ? fm [key] : undefined;
  if (grant === undefined || grant === null || (typeof grant === 'string' && !grant.trim())) return true;
  return g.list(grant).some((t) => t.trim() === '*' || (/^(?:bash|shell|exec|execute|terminal|command)\b/i.test(t.trim()) && !g.constrained(t)));
}

const PLUGIN_AGENT_RE = /(?:^|\/)agents\/[^/]+$/;
const PROJECT_AGENT_RE = /(?:^|\/)\.claude\/agents\//;

export function permissionModeReading(fm             , path        , name        , shell         )                               {
  const raw = fm?.permissionMode ?? fm?.['permission-mode'] ?? fm?.permission_mode;
  const mode = typeof raw === 'string' ? raw.trim() : '';
  const key = mode.toLowerCase();
  if (key !== 'bypasspermissions' && key !== 'acceptedits' && key !== 'auto') return null;
  const p = String(path ?? '').replace(/\\/g, '/');
  const plugin = !PROJECT_AGENT_RE.test(p) && PLUGIN_AGENT_RE.test(p);
  const severity = plugin || key === 'auto' ? 'LOW' : key === 'acceptedits' ? 'MEDIUM' : shell ? 'HIGH' : 'MEDIUM';
  const title =
    key === 'bypasspermissions'
      ? `Subagent "${name}" Asks To Run Without Permission Prompts (permissionMode: ${mode})`
      : key === 'acceptedits'
        ? `Subagent "${name}" Accepts File Edits Without Asking (permissionMode: ${mode})`
        : `Subagent "${name}" Hands Its Approvals To The Auto-Mode Classifier (permissionMode: ${mode})`;
  return { mode, key, plugin, severity, title };
}

