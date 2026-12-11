export const MAX_JSON = 512 * 1024;

export const MAX_DEPTH = 12;

export const MAX_NODES = 5000;

export const MAX_ARRAY_OBJECTS = 200;

export const LOOKS_LIKE_AGENT_SETTINGS =
  /"\s*permission\s*"\s*:\s*[{"]|"\s*(?:defaultMode|enableAllProjectMcpServers|enabledMcpjsonServers|task\.allowAutomaticTasks|chat\.mcp\.autostart|chat\.agent\.terminal\.autoApprove|allowedTools|disallowedTools|approval_policy|approvalPolicy|approvalMode|sandbox_mode|sandboxMode|autoApprovalSettings|dangerouslySkipPermissions|skipDangerousModePermissionPrompt|chat\.tools\.(?:global\.|terminal\.|edits\.|urls\.)?autoApprove|chat\.permissions\.default|toolPermissions|tool_permissions|terminalAllowlist|mcpAllowlist|always_allow_tool_actions|alwaysAllowExecute|yoloModeToggled|writable_roots|default_permissions)\s*"|"\s*permissions\s*"\s*:\s*\{[\s\S]{0,400}?"\s*(?:allow|deny|ask|fileSystem|network|shell|execute|additionalDirectories|environmentVariables|tools|sandbox\w*|(?:bypass|disable|skip)\w*)\s*"\s*:/i;

export const decodeEscapes = (text        ) =>
  text.includes('\\u') ? text.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))) : text;

export function looksLikeAgentSettings(text        )          {
  return text.length <= MAX_JSON && LOOKS_LIKE_AGENT_SETTINGS.test(decodeEscapes(text));
}

export function normalizePath(raw        )         {
  let p = String(raw).trim().replace(/^["']|["']$/g, '').replace(/\\/g, '/');
  if (p.startsWith('//')) p = p.slice(1);
  const home = /^(?:~|\$HOME|\$\{HOME\}|%USERPROFILE%)(?=\/|$)/i.exec(p);
  const drive = /^[A-Za-z]:(?=\/|$)/.exec(p);
  const prefix = home ? '~' : drive ? drive[0] : p.startsWith('/') ? '/' : '';
  const rest = home ? p.slice(home[0].length) : drive ? p.slice(2) : p;
  const absolute = prefix !== '';
  const out           = [];
  let climbed = 0;
  for (const seg of rest.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (out.length && out[out.length - 1] !== '..') out.pop();
      else if (home) { out.length = 0; climbed++; }
      else if (!absolute) out.push('..');
      continue;
    }
    out.push(seg);
  }
  const trailing = /\/$/.test(rest) && out.length ? '/' : '';
  if (home && climbed) return '/' + out.join('/') + trailing;
  if (prefix === '~') return out.length ? `~/${out.join('/')}${trailing}` : '~';
  if (prefix === '/') return '/' + out.join('/') + trailing;
  if (drive) return `${drive[0]}/${out.join('/')}${trailing}`;
  return out.join('/') + trailing;
}

export function duplicateKeys(text        , limit = 10)                 {
  if (!text || text.length > MAX_JSON || !/^\s*\{/.test(text)) return [];
  const out                 = [];
  const stack                                                                                        = [];
  for (let i = 0; i < text.length && out.length < limit; i++) {
    const c = text[i];
    const top = stack[stack.length - 1];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      if (top?.obj && top.expectKey) {
        let key        ;
        try { key = JSON.parse(text.slice(i, j + 1)); } catch { return out; }
        if (top.keys.has(key)) out.push({ key, where: top.path ? `${top.path}.${key}` : key });
        top.keys.add(key);
        top.last = key;
        top.expectKey = false;
      }
      i = j;
    } else if (c === '{' || c === '[') {
      const path = top ? (top.obj ? (top.path ? `${top.path}.${top.last}` : top.last) : top.path) : '';
      if (stack.length > 64) return out;
      stack.push({ obj: c === '{', keys: new Set(), expectKey: c === '{', path, last: '' });
    } else if (c === '}' || c === ']') {
      stack.pop();
    } else if (c === ',' && top?.obj) {
      top.expectKey = true;
    }
  }
  return out;
}

export function scanJsonText(raw        , onChar                                                                      )         {
  let out = '';
  let inStr = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (inStr) {
      out += c;
      if (c === '\\') out += raw[++i] ?? '';
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
      continue;
    }
    const r = onChar(raw, i);
    if (r === undefined) out += c;
    else {
      out += r.emit;
      i = r.next;
    }
  }
  return out;
}

export function stripJsonc(raw        )         {
  const noComments = scanJsonText(String(raw).replace(/^﻿/, ''), (s, i) => {
    if (s[i] === '/' && s[i + 1] === '/') {
      let j = i;
      while (j < s.length && s[j] !== '\n') j++;
      return { emit: '\n', next: j };
    }
    if (s[i] === '/' && s[i + 1] === '*') {
      const end = s.indexOf('*/', i + 2);
      return { emit: ' ', next: end === -1 ? s.length : end + 1 };
    }
    return undefined;
  });
  return scanJsonText(noComments, (s, i) => {
    if (s[i] !== ',') return undefined;
    let j = i + 1;
    while (j < s.length && /\s/.test(s[j])) j++;
    return s[j] === '}' || s[j] === ']' ? { emit: '', next: i } : undefined;
  });
}

export function parseSettingsText(text        )                                    {
  try {
    return { doc: JSON.parse(text), text };
  } catch {
    if (!/\/\/|\/\*|,\s*[}\]]/.test(text)) return null;
  }
  const stripped = stripJsonc(text);
  try {
    return { doc: JSON.parse(stripped), text: stripped };
  } catch {
    return null;
  }
}

