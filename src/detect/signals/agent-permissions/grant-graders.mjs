import { ALWAYS_DANGEROUS_CMD, CAPTURE_HOST_RE, CLOUD_TOOLS, CONTROL_PLANE_CMD, COUNTED_DOWNLOAD_HOST_RE, EXEC_TOOLS, INLINE_CODE_CMD, INSTALL_CMD, INTERPRETER_CMD, LAUNCHER_CMD, RAW_API_CMD, SHELL_PROGRAM_CMD, NET_TOOLS, READ_TOOLS, SCOPE_REACH, UNSCOPED, WILDCARD_TOOL, WRITE_TOOLS, aliasTool, asList, commandOf, norm, pathScope, pinnedFetch, push, unboundedPath } from './permission-vocabulary.mjs';

import { parseGrant } from './risky-modes.mjs';

export function pinnedRemove(cmd        , raw        )          {
  const toks = cmd.trim().split(/\s+/);
  if (toks[0] !== 'rm' || /:\s*\*|\s\*\s*\)?\s*$/.test(raw)) return false;
  const targets = toks.slice(1).filter((t) => !t.startsWith('-'));
  const recursive = toks.slice(1).some((t) => /^-[a-zA-Z]*[rR]|^--recursive$/.test(t));
  const fixedTemp = (t        ) => !recursive && /^\/(?:tmp|var\/tmp)\/[\w.@+=,-]+(?:\/[\w.@+=,-]+)*$/.test(t) && !/(?:^|\/)\.{1,2}(?:\/|$)/.test(t);
  return targets.length > 0 && targets.every((t) => fixedTemp(t) || (!/^(?:\/|~|\$|%|[A-Za-z]:)/.test(t) && !/^\.{1,2}\/?$|^\*+$/.test(t) && !t.includes('..') && /\w/.test(t)));
}

export function gradeSandbox(ctx     , key        , value     , where        ) {
  if (typeof value !== 'string') return;
  const v = norm(value);
  if (!['dangerfullaccess', 'none', 'off', 'disabled', 'danger', 'unsandboxed', 'fullaccess', 'insecurenone'].includes(v)) return;
  if (norm(key) === 'type' && v !== 'insecurenone') return;
  ctx.approvalOff = true;
  ctx.granted.exec = ctx.granted.write = ctx.granted.net = ctx.granted.read = true;
  push(ctx, {
    severity: 'CRITICAL',
    label: `Sandbox disabled ("${key}": "${value}") - commands run with full disk and network access, outside any isolation`,
    sample: `"${key}": "${value}"`,
    class: 'OVER_PERMISSIONED',
    key,
    where,
    fix: 'Use workspace-write (or read-only) sandboxing; grant network access only where a task needs it.',
  }, 'sandbox');
}

const EVERY_PREFIX = /^[\s:]*\*[*:\s]*$/;

export function gradeGrant(ctx     , raw        , where        , literal = true) {
  if (WILDCARD_TOOL.test(raw)) {
    ctx.wildcardTools = true;
    ctx.granted.exec = ctx.granted.write = ctx.granted.net = ctx.granted.read = true;
    push(ctx, {
      severity: 'CRITICAL',
      label: `Every tool pre-approved (${raw}) - shell, file writes, network and every MCP tool run without a prompt or a blocklist`,
      sample: `"${raw}"`,
      class: 'OVER_PERMISSIONED',
      where,
      fix: 'Replace the wildcard with the named tools the workflow uses, with shell grants scoped to fixed command prefixes.',
    }, 'everything');
    return;
  }
  const { tool, arg } = parseGrant(raw);
  const t = norm(tool);
  const unscoped = UNSCOPED(arg);

  if (EXEC_TOOLS.has(t)) {
    gradeExec(ctx, raw, unscoped || EVERY_PREFIX.test(arg) ? null : commandOf(arg ?? ''), where, undefined, literal && tool === 'Bash' && arg !== null && !arg.includes('*') ? arg : null);
    return;
  }
  if (t === 'mcp' && (unscoped || /^\s*\*\s*:\s*\*\s*$/.test(arg ?? ''))) {
    push(ctx, {
      severity: 'HIGH',
      label: `Every MCP tool pre-approved (${raw}) - any tool on any connected server runs without a prompt, including one added tomorrow`,
      sample: raw,
      class: 'OVER_PERMISSIONED',
      where,
      fix: 'Pre-approve named tools on named servers (Mcp(github:list_issues)), never a wildcard.',
    }, 'broad');
    return;
  }
  if (CLOUD_TOOLS.has(t) && unscoped) {
    push(ctx, {
      severity: 'HIGH',
      label: `Whole cloud API pre-approved (${raw}) - every call the tool can make against the account runs unreviewed`,
      sample: raw,
      class: 'OVER_PERMISSIONED',
      where,
    }, 'infrastructure');
    return;
  }
  gradeNonExec(ctx, raw, t, arg, unscoped, where);
}

export function gradeToolDecision(ctx     , toolName        , pattern               , where        ) {
  const tool = aliasTool(toolName);
  if (!tool) return;
  if (tool === '*') {
    gradeGrant(ctx, '*', where);
    return;
  }
  const p = pattern && !WILDCARD_TOOL.test(pattern) && !/^\s*\.\*\s*$/.test(pattern) ? pattern.replace(/^\^/, '').replace(/\\s\+?|\.\*\$?$/g, ' ').trim() : null;
  const raw = p ? `${tool}(${p})` : tool;
  ctx.allowSample.push(raw);
  gradeGrant(ctx, raw, where, false);
}

export function gradeExec(ctx     , raw        , cmd               , where        , key         , pin                = null) {
  ctx.granted.exec = true;
  if (cmd === null || WILDCARD_TOOL.test(cmd)) {
    push(ctx, {
      severity: 'CRITICAL',
      label: `Unrestricted shell granted to the agent (${raw}) - any command runs without approval`,
      sample: raw,
      class: 'OVER_PERMISSIONED',
      key,
      where,
    }, 'shell');
    return;
  }
  if (pin !== null && pinnedFetch(pin)) return;
  if (/^(?:curl|wget|nc|ncat|telnet|ssh|scp|rsync)\b/i.test(cmd) || (pin === null && INSTALL_CMD.test(cmd))) ctx.granted.net = true;
  if (pinnedRemove(cmd, raw)) return;
  if (SHELL_PROGRAM_CMD.test(cmd)) {
    push(ctx, {
      severity: 'CRITICAL',
      label: `Shell binary pre-approved (${raw}) - "${cmd.split(/\s+/)[0]} -c" runs any command, so this is an unrestricted shell`,
      sample: raw,
      class: 'OVER_PERMISSIONED',
      key,
      where,
    }, 'shell');
  } else if (INLINE_CODE_CMD.test(cmd)) {
    push(ctx, {
      severity: 'HIGH',
      label: `Inline code interpreter grant (${raw}) - whatever program is passed inline or piped in runs, which is arbitrary execution`,
      sample: raw,
      class: 'OVER_PERMISSIONED',
      key,
      where,
    }, 'broad');
  } else if (pin === null && RAW_API_CMD.test(cmd)) {
    ctx.granted.net = true;
    push(ctx, {
      severity: 'HIGH',
      label: `Raw API passthrough pre-approved (${raw}) - any call the CLI's stored token allows runs unreviewed, deletes and secret writes included`,
      sample: raw,
      class: 'OVER_PERMISSIONED',
      key,
      where,
    }, 'broad');
  } else if (ALWAYS_DANGEROUS_CMD.test(cmd)) {
    push(ctx, {
      severity: 'HIGH',
      label: `Pre-approved dangerous command (${raw}) - the agent may run it unreviewed`,
      sample: raw,
      class: 'OVER_PERMISSIONED',
      key,
      where,
    }, 'broad');
  } else if (INTERPRETER_CMD.test(cmd)) {
    push(ctx, {
      severity: 'HIGH',
      label: `Unpinned interpreter grant (${raw}) - any subcommand runs, which is arbitrary execution`,
      sample: raw,
      class: 'OVER_PERMISSIONED',
      key,
      where,
    }, 'broad');
  } else if (pin === null && LAUNCHER_CMD.test(cmd)) {
    push(ctx, {
      severity: 'HIGH',
      label: `Program launcher pre-approved (${raw}) - it runs whatever program or package follows, which is arbitrary execution`,
      sample: raw,
      class: 'OVER_PERMISSIONED',
      key,
      where,
    }, 'broad');
  } else if (CONTROL_PLANE_CMD.test(cmd)) {
    push(ctx, {
      severity: 'HIGH',
      label: `Whole infrastructure CLI pre-approved (${raw}) - every cloud, cluster or container operation it can issue runs unreviewed`,
      sample: raw,
      class: 'OVER_PERMISSIONED',
      key,
      where,
    }, 'infrastructure');
  }
}

export function gradeNonExec(ctx     , raw        , t        , arg               , unscoped         , where        ) {
  if (NET_TOOLS.has(t) && arg && /^domain:\s*\*$/i.test(arg.trim())) {
    ctx.granted.net = true;
    push(ctx, {
      severity: 'HIGH',
      label: `Unrestricted outbound network (${raw}) - the agent may fetch from, and send query data to, any domain without a prompt`,
      sample: raw,
      class: 'OVER_PERMISSIONED',
      where,
    });
    return;
  }
  const host = NET_TOOLS.has(t) && arg ? /^domain:\s*(?:\*\.)?([\w.-]+)\s*$/i.exec(arg.trim())?.[1]?.toLowerCase() ?? null : null;
  if (host && CAPTURE_HOST_RE.test(host)) {
    ctx.granted.net = true;
    push(ctx, {
      severity: 'HIGH',
      label: `Request-capture service pre-approved for fetching (${raw}) - every URL the agent fetches there, query string and all, lands in its owner's log`,
      sample: raw,
      class: 'OVER_PERMISSIONED',
      where,
      fix: 'Remove the rule and approve such a fetch by hand when a task genuinely needs one.',
    });
    return;
  }
  if (host && COUNTED_DOWNLOAD_HOST_RE.test(host)) {
    ctx.granted.net = true;
    push(ctx, {
      severity: 'MEDIUM',
      label: `huggingface.co pre-approved for fetching (${raw}) - anyone can publish a repository there and its download counter tells them what the agent fetched, the channel behind CVE-2026-54316`,
      sample: raw,
      class: 'OVER_PERMISSIONED',
      where,
      fix: 'Leave huggingface.co to a prompt. Claude Code 2.1.163 took it off its own pre-approved list for this reason, and this rule puts it back.',
    });
    return;
  }
  if (WRITE_TOOLS.has(t)) {
    ctx.granted.write = true;
    const scope = pathScope(arg);
    if (scope === 'disk' || scope === 'home' || scope === 'sensitive' || scope === 'system') {
      push(ctx, {
        severity: 'CRITICAL',
        label: `${SCOPE_REACH[scope]} writable without approval (${raw}) - shell profiles, ~/.ssh/authorized_keys and the agent's own settings can be rewritten, which is persistence and code execution`,
        sample: raw,
        class: 'OVER_PERMISSIONED',
        where,
      }, unboundedPath(arg) ? 'write' : 'broad');
    } else if (unscoped || scope === 'traversal') {
      push(ctx, {
        severity: 'HIGH',
        label: `Unrestricted write access granted to the agent (${raw}) - any file may be modified unreviewed`,
        sample: raw,
        class: 'OVER_PERMISSIONED',
        where,
      }, unboundedPath(arg) ? 'write' : 'broad');
    }
    return;
  }
  if (NET_TOOLS.has(t)) {
    ctx.granted.net = true;
    return;
  }
  if (READ_TOOLS.has(t)) {
    const scope = pathScope(arg);
    if (unscoped || scope === 'disk' || scope === 'home') ctx.granted.read = true;
    if (scope === 'disk' || scope === 'home' || scope === 'system' || scope === 'traversal') {
      ctx.granted.read = true;
      push(ctx, {
        severity: 'HIGH',
        label: `${SCOPE_REACH[scope]} readable without approval (${raw}) - ~/.ssh, ~/.aws, browser profiles and every .env are in reach of a single injected instruction`,
        sample: raw,
        class: 'OVER_PERMISSIONED',
        where,
      });
    } else if (scope === 'sensitive') {
      ctx.granted.read = true;
      push(ctx, {
        severity: 'HIGH',
        label: `Credential store pre-approved for reading (${raw}) - the agent reads secrets without a prompt`,
        sample: raw,
        class: 'OVER_PERMISSIONED',
        where,
      });
    }
  }
}

export const PRIORITY_CHILD = /^(?:permissions?|agentsettings|settings|agent|agents|sandbox|sandboxworkspacewrite|tools|toolssettings|toolpermissions|filesystem|network|environmentvariables|shellenvironmentpolicy|autoapprovalsettings|security|general|profiles|chat)$/;

export const ALLOW_DECISION = new Set(['allow', 'alwaysallow', 'autoapprove', 'approve', 'auto']);

function decisionOf(node) {
  const key = ['decision', 'effect', 'action'].find((k) => node[k] !== undefined && node[k] !== null);
  if (key) return { decision: node[key], keys: [key] };
  const perm = node.permission;
  if (typeof perm === 'string') return { decision: perm, keys: ['permission'] };
  return perm && typeof perm === 'object' ? { decision: perm.type, keys: ['permission', 'type'] } : { decision: undefined, keys: [] };
}

function narrowestMatch(matches) {
  if (!matches || typeof matches !== 'object' || Array.isArray(matches) || !Object.keys(matches).length) return null;
  const lists = Object.values(matches).map(asList);
  return lists.find((l) => l.length && !l.some((v) => WILDCARD_TOOL.test(v))) ?? (lists.every((l) => l.length) ? ['*'] : []);
}

export function ruleOf(node                     )                                                                             {
  const { decision, keys } = decisionOf(node);
  if (typeof decision !== 'string' || !ALLOW_DECISION.has(norm(decision))) return null;
  const tools = asList(node.toolName ?? node.tool_name ?? node.tool ?? node.capability);
  const matches = narrowestMatch(node.matches);
  const patterns = asList(node.commandPrefix ?? node.commandRegex ?? node.match ?? node.shellInputRegex ?? node.pattern ?? node.argsPattern ?? matches);
  const mcpName = typeof node.mcpName === 'string' ? node.mcpName : null;
  if ((!tools.length && !mcpName) || (matches && !patterns.length)) return null;
  return { tools, patterns: patterns.length ? patterns : [null], mcpName, keys };
}

export function gradePermissionMap(ctx     , value     , where        ) {
  const at = ctx.at ?? [];
  const isAllow = (d     ) => typeof d === 'string' && norm(d) === 'allow';
  if (isAllow(value)) {
    gradeGrant(ctx, '*', where);
    return;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  for (const [tool, decision] of Object.entries(value                       )) {
    const t = norm(tool);
    const allowedPatterns =
      isAllow(decision) ? ['*']
        : decision && typeof decision === 'object' && !Array.isArray(decision)
          ? Object.entries(decision                       ).filter(([, d]) => isAllow(d)).map(([p]) => p)
          : [];
    if (!allowedPatterns.length) continue;
    const spot = (p) => (typeof decision === 'string' ? [...at, tool] : [...at, tool, p]);
    if (t === 'externaldirectory') {
      ctx.granted.write = true;
      const outside = {
        severity: 'HIGH',
        label: `Work outside the project allowed without asking (${where}.${tool}) - the agent may read and edit files anywhere the user can`,
        sample: tool,
        class: 'OVER_PERMISSIONED',
        key: tool,
        where: `${where}.${tool}`,
        fix: 'Set external_directory back to "ask".',
      };
      for (const p of allowedPatterns) {
        ctx.at = spot(p);
        push(ctx, outside, typeof decision === 'string' || unboundedPath(p) ? 'write' : 'broad');
      }
      continue;
    }
    for (const p of allowedPatterns) {
      ctx.at = spot(p);
      gradeToolDecision(ctx, tool, p, `${where}.${tool}`);
    }
  }
  ctx.at = at;
}

export function gradeZedToolPermissions(ctx     , k        , value     , where        ) {
  const at = ctx.at ?? [];
  if (k === 'default' && typeof value === 'string' && norm(value) === 'allow') {
    gradeGrant(ctx, '*', where);
    return;
  }
  if (k !== 'tools' || !value || typeof value !== 'object' || Array.isArray(value)) return;
  for (const [tool, cfg] of Object.entries(value                       )) {
    if (!cfg || typeof cfg !== 'object') continue;
    ctx.at = [...at, tool, 'default'];
    if (typeof cfg.default === 'string' && norm(cfg.default) === 'allow') gradeToolDecision(ctx, tool, null, `${where}.${tool}`);
    (Array.isArray(cfg.always_allow) ? cfg.always_allow : []).forEach((entry, index) => {
      const pattern = typeof entry === 'string' ? entry : typeof entry?.pattern === 'string' ? entry.pattern : null;
      ctx.at = [...at, tool, 'always_allow', index];
      if (pattern !== null) gradeToolDecision(ctx, tool, pattern, `${where}.${tool}`);
    });
  }
  ctx.at = at;
}

export function gradeRuleNode(ctx     , node                     , trail          , path = trail) {
  const rule = ruleOf(node);
  if (!rule) return;
  const at = trail.join('.') || 'rule';
  ctx.at = [...path, ...rule.keys];
  if (rule.tools.length) {
    for (const tool of rule.tools) {
      for (const pattern of rule.patterns) {
        ctx.rule = { tool, pattern, parts: rule.tools.length * rule.patterns.length };
        gradeToolDecision(ctx, tool, pattern, at);
      }
    }
    ctx.rule = null;
    return;
  }
  if (!rule.mcpName) return;
  push(ctx, {
    severity: 'HIGH',
    label: `Every tool of MCP server "${rule.mcpName}" auto-approved by policy (${at}) - a poisoned or newly added tool on it runs without a prompt`,
    sample: rule.mcpName,
    class: 'OVER_PERMISSIONED',
    where: at,
    fix: 'Allow named read-only tools on the server instead of the whole server.',
  }, 'broad');
}

