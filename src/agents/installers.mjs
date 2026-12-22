import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SettingsFileError, readJsonFile, writeFileAtomic, writeJsonFile } from '../core/json-file.mjs';
import { LLM_PROXY_BASE, PACKAGE_SPEC, NOFLY_ANY_HOOK_RE, SELF_PATH, hookCommand, noflyHookRe, powershellCommand, refreshedHookCommand } from './hook-command.mjs';
import { kimiHome } from '../inventory/discovery/platform.mjs';
import { VERSION } from '../core/version.mjs';
import { CLINE_EVENTS, clineHookDirs, copilotHookFile, hasFlatHook, hasGroupedHook } from './hook-files.mjs';
import { matcherFor } from './vendor-tools.mjs';
import { readFailure, readRegularText } from '../core/safe-read.mjs';

export const AGENT_LABELS = {
  claude: 'Claude Code',
  cursor: 'Cursor',
  windsurf: 'Windsurf',
  gemini: 'Gemini CLI',
  codex: 'OpenAI Codex CLI',
  copilot: 'GitHub Copilot CLI',
  cline: 'Cline',
  aider: 'Aider',
  'qwen-code': 'Qwen Code',
  qoder: 'Qoder',
  antigravity: 'Antigravity',
  droid: 'Factory Droid',
  kimi: 'Kimi Code',
  crush: 'Crush',
  augment: 'Augment',
  kiro: 'Kiro',
  goose: 'Goose',
  opencode: 'OpenCode',
  amp: 'Amp',
};

export const AGENT_KEYS = Object.keys(AGENT_LABELS);

export const NO_HOOK_AGENTS = {
  zed: { label: 'Zed', why: 'Zed has no tool hook - only fixed allow, confirm and deny rules - so NoFly cannot screen its tool calls.' },
  continue: { label: 'Continue', why: 'Continue has no tool hook - only fixed allow, ask and exclude rules in ~/.continue/permissions.yaml - so NoFly cannot screen its tool calls.' },
  roo: { label: 'Roo Code', why: 'Roo Code has no tool hook, so NoFly cannot screen its tool calls.' },
  trae: { label: 'Trae', why: 'NoFly has no hook installer for Trae, so it cannot screen its tool calls.', proxy: false },
};

export function noHookNote(key) {
  const a = NO_HOOK_AGENTS[key];
  if (!a) return null;
  return a.proxy === false ? a.why : `${a.why} Route its model traffic through the LLM Guard instead: start nofly llm-proxy and set its OpenAI-compatible base URL to ${LLM_PROXY_BASE}.`;
}

function readSettingsText(file) {
  try {
    return readRegularText(file);
  } catch (error) {
    throw new SettingsFileError(`${file} could not be read (${readFailure(error)}) - nothing was changed.`);
  }
}


export const TOOL_GUARD_MATCHERS = {
  claude: matcherFor('claude'),
  codex: matcherFor('codex'),
  cline: matcherFor('cline'),
};


export const RESULT_GUARD_MATCHERS = {
  claude: 'WebFetch|WebSearch|Read|NotebookRead|Grep|ReadMcpResourceTool|Agent|Task|TaskOutput|BashOutput|Bash|PowerShell|mcp__.*',
  codex: 'WebFetch|WebSearch|web_search|Read|Bash|shell|local_shell|exec_command|mcp__.*',
};

export function widenToolGuardMatcher(list, required) {
  return widenGroupMatcher(list, required, 'tool-guard');
}

export function widenGroupMatcher(list, required, verb) {
  if (!Array.isArray(list)) return false;
  const verbRe = new RegExp(`\\b${verb}\\b`);
  let changed = false;
  for (const g of list) {
    if (!Array.isArray(g?.hooks) || !g.hooks.some((h) => verbRe.test(String(h?.command || '')) && /nofly/i.test(String(h?.command || '')))) continue;
    const cur = typeof g.matcher === 'string' ? g.matcher : '';
    if (!cur || cur === '*' || cur === '.*') continue;
    const have = new Set(cur.split('|').map((s) => s.trim()));
    const missing = required.split('|').filter((n) => !have.has(n));
    if (!missing.length) continue;
    g.matcher = [...cur.split('|').map((s) => s.trim()).filter(Boolean), ...missing].join('|');
    changed = true;
  }
  return changed;
}

function refreshCommands(hooks) {
  let changed = false;
  for (const h of hooks) {
    if (!h || typeof h.command !== 'string' || !NOFLY_ANY_HOOK_RE.test(h.command)) continue;
    const next = refreshedHookCommand(h.command);
    if (next !== h.command) {
      h.command = next;
      changed = true;
    }
  }
  return changed;
}

function refreshGrouped(container) {
  let changed = false;
  for (const list of Object.values(container ?? {})) {
    if (!Array.isArray(list)) continue;
    for (const g of list) if (Array.isArray(g?.hooks) && refreshCommands(g.hooks)) changed = true;
  }
  return changed;
}

function refreshFlat(container) {
  let changed = false;
  for (const list of Object.values(container ?? {})) if (Array.isArray(list) && refreshCommands(list)) changed = true;
  return changed;
}

function hooksOf(settings, file) {
  if (settings.hooks === undefined || settings.hooks === null) settings.hooks = {};
  if (typeof settings.hooks !== 'object' || Array.isArray(settings.hooks)) {
    throw new SettingsFileError(`${file}: "hooks" is not an object - fix it first; nothing was changed.`);
  }
  return settings.hooks;
}

function eventList(container, key, file) {
  if (container[key] === undefined || container[key] === null) container[key] = [];
  if (!Array.isArray(container[key])) {
    throw new SettingsFileError(`${file}: "${key}" is not a list - fix it first; nothing was changed.`);
  }
  return container[key];
}

export function installCodexAt(file, portable) {
  const settings = readJsonFile(file);
  let changed = dropLegacyCodexEvents(settings);
  const hooks = hooksOf(settings, file);
  const pre = eventList(hooks, 'PreToolUse', file);
  const post = eventList(hooks, 'PostToolUse', file);
  const prompt = eventList(hooks, 'UserPromptSubmit', file);
  if (!hasGroupedHook(pre, 'tool-guard')) {
    pre.push({ matcher: TOOL_GUARD_MATCHERS.codex, hooks: [{ type: 'command', command: hookCommand('tool-guard --agent codex', { portable }) }] });
    changed = true;
  } else if (widenToolGuardMatcher(pre, TOOL_GUARD_MATCHERS.codex)) changed = true;
  if (!hasGroupedHook(post, 'result-guard')) {
    post.push({ matcher: RESULT_GUARD_MATCHERS.codex, hooks: [{ type: 'command', command: hookCommand('result-guard --agent codex', { portable }) }] });
    changed = true;
  } else if (widenGroupMatcher(post, RESULT_GUARD_MATCHERS.codex, 'result-guard')) changed = true;
  if (!hasGroupedHook(prompt, 'prompt-guard')) {
    prompt.push({ hooks: [{ type: 'command', command: hookCommand('prompt-guard --agent codex', { portable }) }] });
    changed = true;
  }
  if (refreshGrouped(hooks)) changed = true;
  if (changed) {
    writeJsonFile(file, settings);
  }
  return { file, changed };
}

export const AGENT_INSTALLERS = {
  claude(global) {
    const portable = !global;
    const dir = global ? path.join(os.homedir(), '.claude') : path.join(process.cwd(), '.claude');
    const file = path.join(dir, 'settings.json');
    const settings = readJsonFile(file);
    const hooks = hooksOf(settings, file);
    const pre = eventList(hooks, 'PreToolUse', file);
    const post = eventList(hooks, 'PostToolUse', file);
    const prompt = eventList(hooks, 'UserPromptSubmit', file);
    const start = eventList(hooks, 'SessionStart', file);
    const loaded = eventList(hooks, 'InstructionsLoaded', file);
    const stop = eventList(hooks, 'Stop', file);
    const elicit = eventList(hooks, 'Elicitation', file);
    let changed = false;
    if (!hasGroupedHook(pre, 'tool-guard')) {
      pre.push({ matcher: TOOL_GUARD_MATCHERS.claude, hooks: [{ type: 'command', command: hookCommand('tool-guard --agent claude', { portable }) }] });
      changed = true;
    } else if (widenToolGuardMatcher(pre, TOOL_GUARD_MATCHERS.claude)) changed = true;
    if (!hasGroupedHook(post, 'result-guard')) {
      post.push({ matcher: RESULT_GUARD_MATCHERS.claude, hooks: [{ type: 'command', command: hookCommand('result-guard --agent claude', { portable }) }] });
      changed = true;
    } else if (widenGroupMatcher(post, RESULT_GUARD_MATCHERS.claude, 'result-guard')) changed = true;

    if (!hasGroupedHook(prompt, 'prompt-guard')) {
      prompt.push({ hooks: [{ type: 'command', command: hookCommand('prompt-guard --agent claude', { portable }) }] });
      changed = true;
    }

    if (!hasGroupedHook(pre, 'plan-guard')) {
      pre.push({ matcher: 'ExitPlanMode', hooks: [{ type: 'command', command: hookCommand('plan-guard --agent claude', { portable }) }] });
      changed = true;
    }

    if (!hasGroupedHook(start, 'session-guard')) {
      start.push({ hooks: [{ type: 'command', command: hookCommand('session-guard --agent claude', { portable }) }] });
      changed = true;
    }
    if (!hasGroupedHook(loaded, 'context-guard')) {
      loaded.push({ hooks: [{ type: 'command', command: hookCommand('context-guard --agent claude', { portable }) }] });
      changed = true;
    }
    if (!hasGroupedHook(stop, 'answer-guard')) {
      stop.push({ hooks: [{ type: 'command', command: hookCommand('answer-guard --agent claude', { portable }) }] });
      changed = true;
    }
    if (!hasGroupedHook(elicit, 'elicitation-guard')) {
      elicit.push({ hooks: [{ type: 'command', command: hookCommand('elicitation-guard --agent claude', { portable }) }] });
      changed = true;
    }
    if (refreshGrouped(hooks)) changed = true;
    if (changed) {
      writeJsonFile(file, settings);
    }
    return { file, changed };
  },

  codex(global) {
    const dir = global ? path.join(os.homedir(), '.codex') : path.join(process.cwd(), '.codex');
    return { ...installCodexAt(path.join(dir, 'hooks.json'), !global), note: CODEX_TRUST_NOTE };
  },

  gemini(global) {
    const portable = !global;
    const dir = global ? path.join(os.homedir(), '.gemini') : path.join(process.cwd(), '.gemini');
    const file = path.join(dir, 'settings.json');
    const settings = readJsonFile(file);
    const hooks = hooksOf(settings, file);
    const before = eventList(hooks, 'BeforeTool', file);
    const after = eventList(hooks, 'AfterTool', file);
    const prompt = eventList(hooks, 'BeforeAgent', file);
    let changed = false;
    if (!hasGroupedHook(before, 'tool-guard')) {
      before.push({ matcher: '.*', hooks: [{ type: 'command', command: hookCommand('tool-guard --agent gemini', { portable }) }] });
      changed = true;
    }
    if (!hasGroupedHook(after, 'result-guard')) {
      after.push({ matcher: '.*', hooks: [{ type: 'command', command: hookCommand('result-guard --agent gemini', { portable }) }] });
      changed = true;
    }
    if (!hasGroupedHook(prompt, 'prompt-guard')) {
      prompt.push({ hooks: [{ type: 'command', command: hookCommand('prompt-guard --agent gemini', { portable }) }] });
      changed = true;
    }
    if (refreshGrouped(hooks)) changed = true;
    if (changed) {
      writeJsonFile(file, settings);
    }
    return { file, changed };
  },

  cursor(global) {
    const portable = !global;
    const dir = global ? path.join(os.homedir(), '.cursor') : path.join(process.cwd(), '.cursor');
    const file = path.join(dir, 'hooks.json');
    const cfg = readJsonFile(file);
    if (cfg.version === undefined) cfg.version = 1;
    const hooks = hooksOf(cfg, file);
    let changed = false;
    const wire = (event, command) => {
      const list = eventList(hooks, event, file);
      if (!hasFlatHook(list)) {
        list.push({ command });
        changed = true;
      }
    };
    wire('beforeShellExecution', hookCommand('tool-guard --agent cursor', { portable }));
    wire('beforeMCPExecution', hookCommand('tool-guard --agent cursor', { portable }));
    wire('afterFileEdit', hookCommand('result-guard --agent cursor', { portable }));
    wire('afterMCPExecution', hookCommand('result-guard --agent cursor', { portable }));
    wire('afterShellExecution', hookCommand('result-guard --agent cursor', { portable }));

    wire('beforeSubmitPrompt', hookCommand('prompt-guard --agent cursor', { portable }));
    if (refreshFlat(hooks)) changed = true;
    if (changed) {
      writeJsonFile(file, cfg);
    }
    return { file, changed };
  },

  windsurf(global) {
    const portable = !global;
    const dir = global ? path.join(os.homedir(), '.codeium', 'windsurf') : path.join(process.cwd(), '.windsurf');
    const file = path.join(dir, 'hooks.json');
    const cfg = readJsonFile(file);
    const hooks = hooksOf(cfg, file);
    let changed = false;
    const wire = (event, command) => {
      const list = eventList(hooks, event, file);
      if (!hasFlatHook(list)) {
        list.push({ command });
        changed = true;
      }
    };
    wire('pre_run_command', hookCommand('tool-guard --agent windsurf', { portable }));
    wire('pre_write_code', hookCommand('tool-guard --agent windsurf', { portable }));
    wire('pre_mcp_tool_use', hookCommand('tool-guard --agent windsurf', { portable }));
    wire('post_mcp_tool_use', hookCommand('result-guard --agent windsurf', { portable }));
    if (refreshFlat(hooks)) changed = true;
    if (changed) {
      writeJsonFile(file, cfg);
    }
    return { file, changed };
  },

  copilot(global) {
    const portable = !global;
    const file = copilotHookFile(global);
    const desired = copilotHooks(portable);
    let current = null;
    try {
      current = fs.existsSync(file) ? readJsonFile(file) : null;
    } catch {
      current = null;
    }
    if (current && JSON.stringify(current) === JSON.stringify(desired)) return { file, changed: false };
    writeJsonFile(file, desired);
    return { file, changed: true };
  },

  cline(global) {
    const portable = !global;
    const dir = clineHookDirs(global)[0];
    const planned = [];
    for (const [event, verb] of Object.entries(CLINE_EVENTS)) {
      const file = path.join(dir, event);
      const body = clineScript(verb, portable);
      let current = null;
      try {
        current = readRegularText(file);
      } catch (error) {
        if (error.code !== 'ENOENT') throw new SettingsFileError(`${file} could not be read (${readFailure(error)}) - nothing was changed.`);
        current = null;
      }
      if (current === body) continue;
      if (current != null && !CLINE_MARK_RE.test(current)) {
        throw new SettingsFileError(`${file} already holds a ${event} hook that is not NoFly's - Cline runs one script per event, so merge it by hand; nothing was changed.`);
      }
      planned.push({ file, body });
    }
    let changed = dropLegacyClineHooks(global);
    for (const { file, body } of planned) {
      writeFileAtomic(file, body);
      fs.chmodSync(file, 0o755);
      changed = true;
    }
    return { file: dir, changed };
  },

  aider(global) {
    const portable = !global;
    const file = global ? path.join(os.homedir(), '.aider.conf.yml') : path.join(process.cwd(), '.aider.conf.yml');
    let text = fs.existsSync(file) ? readSettingsText(file) : '';
    if (/#\s*nofly llm guard/i.test(text) || text.includes(LLM_PROXY_BASE)) {
      return { file, changed: false };
    }
    const existing = /^\s*openai-api-base\s*:\s*(\S.*)$/m.exec(text);
    if (existing) {
      return {
        file,
        changed: false,
        note: `${file} already sets openai-api-base (${existing[1].trim()}), so NoFly left it alone - a second key would silently replace yours. To screen Aider, point it at ${LLM_PROXY_BASE} and give nofly llm-proxy your endpoint as its upstream.`,
      };
    }
    const block =
      `\n# --- nofly llm guard ---\n` +
      `# Routes Aider's model traffic through the NoFly LLM Guard proxy so every\n` +
      `# prompt/response is policy-screened. Requires: nofly llm-proxy (running).\n` +
      `openai-api-base: ${LLM_PROXY_BASE}\n` +
      `# --- end nofly ---\n`;
    writeFileAtomic(file, (text.endsWith('\n') || !text ? text : text + '\n') + block);
    return { file, changed: true };
  },

  'qwen-code'(global) {
    const portable = !global;
    const file = homeOrCwd(global, '.qwen', 'settings.json');
    const settings = readJsonFile(file);
    const hooks = hooksOf(settings, file);
    let changed = false;
    for (const [event, verb, matcher] of QWEN_EVENTS) {
      const list = eventList(hooks, event, file);
      if (hasGroupedHook(list, verb)) continue;
      list.push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command: hookCommand(`${verb} --agent qwen-code`, { portable }), name: `nofly-${verb}`, timeout: HOOK_TIMEOUT_SEC }] });
      changed = true;
    }
    if (refreshGrouped(hooks)) changed = true;
    if (changed) writeJsonFile(file, settings);
    return { file, changed, ...(global ? {} : { note: 'Qwen Code loads project hooks only in a folder you have trusted.' }) };
  },

  qoder(global) {
    const portable = !global;
    const file = homeOrCwd(global, '.qoder', 'settings.json');
    const settings = readJsonFile(file);
    const hooks = hooksOf(settings, file);
    let changed = false;
    for (const [event, verb] of QODER_EVENTS) {
      const list = eventList(hooks, event, file);
      if (hasGroupedHook(list, verb)) continue;
      list.push({ hooks: [{ type: 'command', command: hookCommand(`${verb} --agent qoder`, { portable }), timeout: HOOK_TIMEOUT_SEC }] });
      changed = true;
    }
    if (refreshGrouped(hooks)) changed = true;
    if (changed) writeJsonFile(file, settings);
    return { file, changed };
  },

  antigravity(global) {
    const file = antigravityHookFile(global);
    const cfg = readJsonFile(file);
    if (cfg.nofly !== undefined && (cfg.nofly === null || typeof cfg.nofly !== 'object' || Array.isArray(cfg.nofly))) {
      throw new SettingsFileError(`${file}: "nofly" is not an object - fix it first; nothing was changed.`);
    }
    const group = cfg.nofly ?? (cfg.nofly = {});
    let changed = false;
    if (group.enabled !== true) {
      group.enabled = true;
      changed = true;
    }
    const pre = eventList(group, 'PreToolUse', file);
    if (!hasGroupedHook(pre, 'tool-guard')) {
      pre.push({ matcher: '*', hooks: [{ type: 'command', command: hookCommand('tool-guard --agent antigravity', { portable: !global }), timeout: HOOK_TIMEOUT_SEC }] });
      changed = true;
    }
    if (refreshGrouped(group)) changed = true;
    if (changed) writeJsonFile(file, cfg);
    return { file, changed, note: ANTIGRAVITY_NOTE };
  },

  crush(global) {
    const command = hookCommand('tool-guard --agent crush', { portable: !global });
    const { rc, json } = crushHookFiles(global);
    const rcFile = rc.find((f) => fs.existsSync(f));
    const jsonFile = json.find((f) => fs.existsSync(f));
    if (rcFile || !jsonFile) {
      const file = rcFile ?? rc[0];
      const text = rcFile ? readSettingsText(file) : '';
      if (noflyHookRe('tool-guard').test(text)) return { file, changed: false, note: CRUSH_NOTE };
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const head = text.trim() ? `${text.replace(/\s+$/, '')}\n` : '';
      writeFileAtomic(file, `${head}hook add PreToolUse --name ${CRUSH_HOOK_NAME} --timeout ${HOOK_TIMEOUT_SEC} --command ${shSingle(command)}\n`);
      return { file, changed: true, note: CRUSH_NOTE };
    }
    const settings = readJsonFile(jsonFile);
    const list = eventList(hooksOf(settings, jsonFile), 'PreToolUse', jsonFile);
    if (hasFlatHook(list)) return { file: jsonFile, changed: false, note: CRUSH_NOTE };
    list.push({ name: CRUSH_HOOK_NAME, command, timeout: HOOK_TIMEOUT_SEC });
    writeJsonFile(jsonFile, settings);
    return { file: jsonFile, changed: true, note: CRUSH_NOTE };
  },

  kimi() {
    const file = kimiConfigFile();
    const text = fs.existsSync(file) ? readSettingsText(file) : '';
    if (/^\s*hooks\s*=/m.test(text)) throw new SettingsFileError(`${file}: "hooks" is written as an inline value, and a [[hooks]] table beside it would stop Kimi Code loading the file - fix it first; nothing was changed.`);
    const blocks = kimiHookBlocks(text);
    const add = KIMI_EVENTS.filter(([, verb]) => !blocks.some((b) => noflyHookRe(verb).test(b.body))).map(([event, verb]) =>
      `[[hooks]]\nevent = "${event}"\ncommand = ${tomlString(hookCommand(`${verb} --agent kimi`))}\ntimeout = ${HOOK_TIMEOUT_SEC}\n`);
    if (!add.length) return { file, changed: false, note: KIMI_NOTE };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const head = text.trim() ? `${text.replace(/\s+$/, '')}\n\n` : '';
    writeFileAtomic(file, `${head}${add.join('\n')}`);
    return { file, changed: true, note: KIMI_NOTE };
  },

  droid(global) {
    const portable = !global;
    const docs = droidHookFiles(homeOrCwd(global, '.factory')).map((file) => ({
      file,
      direct: path.basename(file) === 'hooks.json',
      doc: fs.existsSync(file) ? readJsonFile(file) : null,
    }));
    const touched = new Set();
    for (const [event, verb] of DROID_EVENTS) {
      const target = docs.find((d) => Array.isArray(droidEvents(d)?.[event])) ?? docs[2];
      target.doc ??= {};
      const container = target.direct ? target.doc : hooksOf(target.doc, target.file);
      const list = eventList(container, event, target.file);
      if (hasGroupedHook(list, verb)) continue;
      list.push({ hooks: [{ type: 'command', command: hookCommand(`${verb} --agent droid`, { portable }), timeout: HOOK_TIMEOUT_SEC }] });
      touched.add(target);
    }
    for (const d of docs) if (refreshGrouped(droidEvents(d))) touched.add(d);
    for (const d of touched) writeJsonFile(d.file, d.doc);
    const written = [...touched].map((d) => d.file);
    const disabled = docs.find((d) => droidEvents(d)?.hooksDisabled === true);
    const notes = [
      written.length > 1 ? `Droid takes each event from the first of settings.local.json, hooks.json and settings.json that defines it, so the guard was added where each event already lives: ${written.map((f) => path.basename(f)).join(', ')}.` : null,
      disabled ? `${disabled.file} sets hooksDisabled, so Droid runs no hooks at all until that is removed.` : null,
    ].filter(Boolean);
    return { file: written[0] ?? docs[2].file, changed: written.length > 0, ...(notes.length ? { note: notes.join(' ') } : {}) };
  },

  augment(global) {
    const portable = !global;
    const base = homeOrCwd(global, '.augment');
    const file = path.join(base, 'settings.json');
    const settings = readJsonFile(file);
    const hooks = hooksOf(settings, file);
    let changed = false;
    for (const [event, verb, matcher] of AUGMENT_EVENTS) {
      const script = augmentScript(base, verb);
      if (writeIfChanged(script, augmentScriptBody(verb, portable))) changed = true;
      const list = eventList(hooks, event, file);
      if (list.some((g) => Array.isArray(g?.hooks) && g.hooks.some((h) => samePath(h?.command, script)))) continue;
      list.push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command: script, timeout: HOOK_TIMEOUT_SEC * 1000 }] });
      changed = true;
    }
    if (changed) writeJsonFile(file, settings);
    return { file, changed, note: 'Restart Auggie so it reads the new hooks. Augment cannot pause a call for approval, so a call NoFly would ask about is refused with the reason.' };
  },

  kiro(global) {
    const file = homeOrCwd(global, '.kiro', 'hooks', 'nofly.json');
    return { ...writeOwnedJson(file, kiroHooks(!global)), note: 'Kiro cannot pause a call for approval, so a call NoFly would ask about is refused with the reason.' };
  },

  goose(global) {
    const dir = homeOrCwd(global, '.agents', 'plugins', 'nofly');
    const manifest = writeOwnedJson(path.join(dir, 'plugin.json'), { name: 'nofly', version: VERSION, description: 'NoFly runtime firewall - screens every tool call and tool result.' });
    const hooks = writeOwnedJson(path.join(dir, 'hooks', 'hooks.json'), gooseHooks(!global));
    return {
      file: hooks.file,
      changed: manifest.changed || hooks.changed,
      note: 'Restart Goose to load the plugin. Goose runs plugin hooks with sh on every platform, so on Windows it needs Git Bash (or another sh) on PATH.',
    };
  },

  opencode(global) {
    const file = global ? path.join(os.homedir(), '.config', 'opencode', 'plugins', 'nofly.js') : path.join(process.cwd(), '.opencode', 'plugins', 'nofly.js');
    return { ...writeOwnedText(file, opencodePlugin(!global)), note: 'Restart OpenCode to load the plugin.' };
  },

  amp(global) {
    const file = global ? path.join(ampConfigDir(), 'plugins', 'nofly.ts') : path.join(process.cwd(), '.amp', 'plugins', 'nofly.ts');
    return { ...writeOwnedText(file, ampPlugin(!global)), note: 'Amp runs plugins in the CLI - run "plugins: reload" from its command palette, or restart it.' };
  },
};

const HOOK_TIMEOUT_SEC = 30;

const QWEN_EVENTS = [
  ['PreToolUse', 'tool-guard', '.*'],
  ['PostToolUse', 'result-guard', '.*'],
  ['UserPromptSubmit', 'prompt-guard', null],
  ['SessionStart', 'session-guard', null],
];

const QODER_EVENTS = [
  ['PreToolUse', 'tool-guard'],
  ['PostToolUse', 'result-guard'],
  ['UserPromptSubmit', 'prompt-guard'],
  ['SessionStart', 'session-guard'],
];

const DROID_EVENTS = QODER_EVENTS;

const ANTIGRAVITY_NOTE = 'Antigravity screens tool calls only: its prompt and tool-result hooks cannot refuse anything, and it does not document what it does when a hook fails, so NoFly always answers with an explicit decision. Run "nofly selftest --agent antigravity" in the surface you use - a forum report says the IDE may not run PreToolUse hooks yet.';

export const antigravityHookFile = (global) => (global ? path.join(os.homedir(), '.gemini', 'config', 'hooks.json') : path.join(process.cwd(), '.agents', 'hooks.json'));

function stripAntigravity(cfg) {
  const group = cfg?.nofly;
  if (!group || typeof group !== 'object' || Array.isArray(group)) return 0;
  const removed = stripEvents(group, stripGrouped);
  if (removed && !Object.keys(group).some((k) => k !== 'enabled')) delete cfg.nofly;
  return removed;
}

const KIMI_EVENTS = QODER_EVENTS;

const KIMI_NOTE = 'Kimi Code reads hooks only from its user config, so the guard covers every project on this machine. Kimi Code lets a call run when a hook fails, so a guard that cannot start screens nothing.';

export const kimiConfigFile = () => path.join(kimiHome(os.homedir(), true), 'config.toml');

const tomlString = (s) => (/['\r\n]/.test(s) ? JSON.stringify(s) : `'${s}'`);

export function kimiHookBlocks(text) {
  const lines = String(text ?? '').split('\n');
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*\[\[\s*hooks\s*\]\]\s*(?:#.*)?\r?$/.test(lines[i])) continue;
    let j = i + 1;
    while (j < lines.length && !/^\s*\[/.test(lines[j])) j++;
    blocks.push({ start: i, end: j, body: lines.slice(i, j).join('\n') });
    i = j - 1;
  }
  return blocks;
}

const CRUSH_HOOK_NAME = 'nofly-tool-guard';

const CRUSH_NOTE = 'Crush runs only PreToolUse hooks, so the guard screens tool calls but not what they return or the prompt. Crush lets a call run when a hook fails or times out.';

const shSingle = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

export function crushHookFiles(global) {
  if (global) {
    const dir = path.join(os.homedir(), '.config', 'crush');
    return { rc: [path.join(dir, 'crushrc')], json: [path.join(dir, 'crush.json')] };
  }
  const dir = process.cwd();
  return { rc: [path.join(dir, '.crushrc'), path.join(dir, 'crushrc')], json: [path.join(dir, 'crush.json'), path.join(dir, '.crush.json')] };
}

export function droidHookFiles(dir) {
  return [path.join(dir, 'settings.local.json'), path.join(dir, 'hooks.json'), path.join(dir, 'settings.json')];
}

function droidEvents(d) {
  if (!d.doc) return null;
  if (d.direct) return d.doc;
  const h = d.doc.hooks;
  return h && typeof h === 'object' && !Array.isArray(h) ? h : null;
}

const AUGMENT_EVENTS = [
  ['PreToolUse', 'tool-guard', '.*'],
  ['PostToolUse', 'result-guard', '.*'],
  ['SessionStart', 'session-guard', null],
];

export const AUGMENT_SCRIPT_RE = /nofly-(?:tool|result|session)-guard\.(?:sh|cmd)/;

export function augmentScript(base, verb, platform = process.platform) {
  return path.join(base, 'hooks', `nofly-${verb}.${platform === 'win32' ? 'cmd' : 'sh'}`);
}

export function augmentScriptBody(verb, portable, platform = process.platform) {
  const args = `${verb} --agent augment`;
  if (platform !== 'win32') return `#!/bin/sh\nexec ${hookCommand(args, { portable })}\n`;
  const run = portable ? `npx -y ${PACKAGE_SPEC} ${args}` : `"${process.execPath}" "${SELF_PATH}" ${args}`;
  return `@echo off\r\n${run}\r\nexit /b %ERRORLEVEL%\r\n`;
}

function samePath(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const norm = (p) => path.resolve(p).replace(/\\/g, '/').toLowerCase();
  return norm(a) === norm(b);
}

function writeIfChanged(file, body) {
  let current = null;
  try {
    current = readRegularText(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw new SettingsFileError(`${file} could not be read (${readFailure(error)}) - nothing was changed.`);
  }
  if (current === body) return false;
  writeFileAtomic(file, body);
  if (process.platform !== 'win32') fs.chmodSync(file, 0o755);
  return true;
}

function ownsJson(cfg) {
  return NOFLY_ANY_HOOK_RE.test(JSON.stringify(cfg ?? {})) || cfg?.name === 'nofly';
}

function writeOwnedJson(file, desired) {
  let current = null;
  if (fs.existsSync(file)) {
    current = readJsonFile(file);
    if (!ownsJson(current)) throw new SettingsFileError(`${file} already exists and is not NoFly's - nothing was changed.`);
  }
  if (current && JSON.stringify(current) === JSON.stringify(desired)) return { file, changed: false };
  writeJsonFile(file, desired);
  return { file, changed: true };
}

export const PLUGIN_MARK_RE = /const NOFLY_PLUGIN = 'nofly (?:opencode|amp) plugin'/;

function writeOwnedText(file, body) {
  let current = null;
  try {
    current = readRegularText(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw new SettingsFileError(`${file} could not be read (${readFailure(error)}) - nothing was changed.`);
  }
  if (current === body) return { file, changed: false };
  if (current != null && !PLUGIN_MARK_RE.test(current)) throw new SettingsFileError(`${file} already exists and is not NoFly's - nothing was changed.`);
  writeFileAtomic(file, body);
  return { file, changed: true };
}

function kiroHook(name, trigger, verb, portable) {
  return { name, trigger, action: { type: 'command', command: hookCommand(`${verb} --agent kiro`, { portable }) }, timeout: HOOK_TIMEOUT_SEC, enabled: true };
}

export function kiroHooks(portable) {
  return {
    version: 'v1',
    hooks: [
      kiroHook('NoFly Tool Guard', 'PreToolUse', 'tool-guard', portable),
      kiroHook('NoFly Result Guard', 'PostToolUse', 'result-guard', portable),
      kiroHook('NoFly Session Guard', 'SessionStart', 'session-guard', portable),
    ],
  };
}

export function gooseHooks(portable) {
  const entry = (verb) => [{ hooks: [{ type: 'command', command: hookCommand(`${verb} --agent goose`, { portable }), timeout: HOOK_TIMEOUT_SEC }] }];
  return { hooks: { PreToolUse: entry('tool-guard'), PostToolUse: entry('result-guard'), SessionStart: entry('session-guard') } };
}

export function ampConfigDir(env = process.env) {
  return env.XDG_CONFIG_HOME ? path.join(path.resolve(env.XDG_CONFIG_HOME), 'amp') : path.join(os.homedir(), '.config', 'amp');
}

const PLUGIN_TIMEOUT_MS = 30_000;

function pluginRunner(agent, portable) {
  const run = portable ? { cmd: 'npx', args: ['-y', PACKAGE_SPEC], shell: true } : { cmd: process.execPath, args: [SELF_PATH], shell: false };
  return [
    "import { spawnSync } from 'node:child_process';",
    `const NOFLY_PLUGIN = 'nofly ${agent} plugin';`,
    `const RUN = ${JSON.stringify(run)};`,
    'function nofly(verb, payload) {',
    `  const r = spawnSync(RUN.cmd, [...RUN.args, verb, '--agent', '${agent}'], { input: JSON.stringify(payload), encoding: 'utf8', timeout: ${PLUGIN_TIMEOUT_MS}, windowsHide: true, shell: RUN.shell && process.platform === 'win32' });`,
    '  try {',
    "    return JSON.parse(String(r.stdout || '').trim() || '{}');",
    '  } catch {',
    '    return {};',
    '  }',
    '}',
    "const refused = (res) => res.decision === 'deny' || res.decision === 'ask';",
  ].join('\n');
}

export function opencodePlugin(portable) {
  return `${pluginRunner('opencode', portable)}
const pending = new Map();
export const NoFly = async ({ directory }) => ({
  'tool.execute.before': async (input, output) => {
    if (pending.size > 1000) pending.clear();
    pending.set(input.callID, output.args);
    const res = nofly('tool-guard', { tool_name: input.tool, tool_input: output.args, session_id: input.sessionID, cwd: directory });
    if (refused(res)) throw new Error(String(res.reason || 'Blocked by NoFly.'));
  },
  'tool.execute.after': async (input, output) => {
    const args = pending.get(input.callID);
    pending.delete(input.callID);
    if (typeof output.output !== 'string') return;
    const res = nofly('result-guard', { tool_name: input.tool, tool_input: args ?? {}, tool_response: output.output, session_id: input.sessionID, cwd: directory });
    if (res.decision === 'block') output.output = String(res.output ?? \`[\${res.reason}]\`);
    else if (res.decision === 'context' && res.note) output.output = \`\${output.output}\\n\\n[NoFly] \${res.note}\`;
  },
});
`;
}

export function ampPlugin(portable) {
  return `${pluginRunner('amp', portable)}
export default function (amp: any) {
  amp.on('tool.call', async (event: any) => {
    const command = amp.helpers?.shellCommandFromToolCall?.(event);
    const shell = typeof command === 'string' && command.trim() !== '';
    const res = nofly('tool-guard', { tool_name: shell ? 'Bash' : event.tool, tool_input: shell ? { command } : event.input, session_id: event.thread?.id, cwd: process.cwd() });
    if (refused(res)) return { action: 'reject-and-continue', message: String(res.reason || 'Blocked by NoFly.') };
    return { action: 'allow' };
  });
  amp.on('tool.result', async (event: any) => {
    if (event.status !== 'done' || typeof event.output !== 'string') return;
    const res = nofly('result-guard', { tool_name: event.tool, tool_input: event.input, tool_response: event.output, session_id: event.thread?.id, cwd: process.cwd() });
    if (res.decision === 'block') return { status: 'done', output: String(res.output ?? \`[\${res.reason}]\`) };
    if (res.decision === 'context' && res.note) return { status: 'done', output: \`\${event.output}\\n\\n[NoFly] \${res.note}\` };
  });
}
`;
}

const CODEX_TRUST_NOTE = 'Codex runs a new hook only after you trust it - approve the NoFly hooks in the review Codex shows at its next start, or they will not run.';

const COPILOT_TIMEOUT_SEC = 30;

function copilotEntry(args, portable) {
  if (portable) return { type: 'command', command: hookCommand(args, { portable }), timeoutSec: COPILOT_TIMEOUT_SEC };
  return { type: 'command', bash: hookCommand(args), powershell: powershellCommand(args), timeoutSec: COPILOT_TIMEOUT_SEC };
}

export function copilotHooks(portable) {
  return {
    version: 1,
    hooks: {
      preToolUse: [copilotEntry('tool-guard --agent copilot', portable)],
      postToolUse: [copilotEntry('result-guard --agent copilot', portable)],
    },
  };
}

const CLINE_MARK = '// nofly cline hook';
const CLINE_MARK_RE = /\/\/ nofly cline hook/;

export function clineScript(verb, portable) {
  const shebang = /\s/.test(process.execPath) ? '#!/usr/bin/env node' : `#!${process.execPath}`;
  const run = portable
    ? `spawnSync('npx', ['-y', ${JSON.stringify(PACKAGE_SPEC)}, ${JSON.stringify(verb)}, '--agent', 'cline'], { stdio: 'inherit', windowsHide: true, shell: process.platform === 'win32' })`
    : `spawnSync(${JSON.stringify(process.execPath)}, [${JSON.stringify(SELF_PATH)}, ${JSON.stringify(verb)}, '--agent', 'cline'], { stdio: 'inherit', windowsHide: true })`;
  return `${shebang}\n${CLINE_MARK}\nconst { spawnSync } = require('child_process');\nconst r = ${run};\nprocess.exit(typeof r.status === 'number' ? r.status : 0);\n`;
}

const CODEX_EVENTS = ['PreToolUse', 'PermissionRequest', 'PostToolUse', 'PreCompact', 'PostCompact', 'SessionStart', 'SessionEnd', 'UserPromptSubmit', 'SubagentStart', 'SubagentStop', 'Stop', 'Interrupt'];

function dropLegacyCodexEvents(settings) {
  let changed = false;
  for (const event of CODEX_EVENTS) {
    const list = settings[event];
    if (!Array.isArray(list) || !stripGrouped(list)) continue;
    changed = true;
    if (!list.length) delete settings[event];
  }
  return changed;
}

function dropLegacyClineHooks(global) {
  const file = global ? path.join(os.homedir(), '.cline', 'hooks.json') : path.join(process.cwd(), '.cline', 'hooks.json');
  if (!fs.existsSync(file)) return false;
  try {
    return uninstallJson(file, nestedStrip(stripGrouped)).changed;
  } catch {
    return false;
  }
}

const isNoFlyHook = (h) => NOFLY_ANY_HOOK_RE.test(String(h?.command ?? h?.bash ?? h?.powershell ?? ''));

function stripGrouped(list) {
  let removed = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    const group = list[i];
    if (!Array.isArray(group?.hooks)) continue;
    const kept = group.hooks.filter((h) => !isNoFlyHook(h));
    removed += group.hooks.length - kept.length;
    if (!kept.length) list.splice(i, 1);
    else if (kept.length !== group.hooks.length) group.hooks = kept;
  }
  return removed;
}

function stripFlat(list) {
  let removed = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    if (isNoFlyHook(list[i])) {
      list.splice(i, 1);
      removed++;
    }
  }
  return removed;
}

function stripEvents(container, strip) {
  if (!container || typeof container !== 'object' || Array.isArray(container)) return 0;
  let removed = 0;
  for (const [event, list] of Object.entries(container)) {
    if (!Array.isArray(list)) continue;
    const n = strip(list);
    removed += n;
    if (n && !list.length) delete container[event];
  }
  return removed;
}

function uninstallJson(file, strip, { dropWhen = (cfg) => !Object.keys(cfg).length } = {}) {
  if (!fs.existsSync(file)) return { file, changed: false, removed: 0 };
  const cfg = readJsonFile(file);
  const removed = strip(cfg);
  if (!removed) return { file, changed: false, removed: 0 };
  if (dropWhen(cfg)) fs.rmSync(file, { force: true });
  else writeJsonFile(file, cfg);
  return { file, changed: true, removed };
}

function nestedStrip(strip) {
  return (cfg) => {
    const removed = stripEvents(cfg.hooks, strip);
    if (removed && cfg.hooks && typeof cfg.hooks === 'object' && !Object.keys(cfg.hooks).length) delete cfg.hooks;
    return removed;
  };
}

const homeOrCwd = (global, ...parts) => (global ? path.join(os.homedir(), ...parts) : path.join(process.cwd(), ...parts));

const AIDER_BLOCK_RE = /\n?# --- nofly llm guard ---\n[\s\S]*?# --- end nofly ---\n?/;

function uninstallCopilot(global) {
  return uninstallCopilotFile(copilotHookFile(global));
}

function uninstallCopilotFile(file) {
  if (!fs.existsSync(file)) return { file, changed: false, removed: 0 };
  const cfg = readJsonFile(file);
  const text = JSON.stringify(cfg);
  if (!NOFLY_ANY_HOOK_RE.test(text)) return { file, changed: false, removed: 0 };
  fs.rmSync(file, { force: true });
  return { file, changed: true, removed: 1 };
}

function uninstallCline(global) {
  let removed = 0;
  for (const dir of clineHookDirs(global)) {
    for (const event of Object.keys(CLINE_EVENTS)) {
      const file = path.join(dir, event);
      let text = null;
      try {
        text = readRegularText(file);
      } catch {
        continue;
      }
      if (!CLINE_MARK_RE.test(text)) continue;
      fs.rmSync(file, { force: true });
      removed++;
    }
  }
  if (dropLegacyClineHooks(global)) removed++;
  return { file: clineHookDirs(global)[0], changed: removed > 0, removed };
}

export const AGENT_UNINSTALLERS_AT = {
  codex: (file) => uninstallJson(file, (cfg) => nestedStrip(stripGrouped)(cfg) + stripEvents(cfg, stripGrouped)),
};

export const AGENT_UNINSTALLERS = {
  claude: (global) => uninstallJson(homeOrCwd(global, '.claude', 'settings.json'), nestedStrip(stripGrouped)),
  codex: (global) => AGENT_UNINSTALLERS_AT.codex(homeOrCwd(global, '.codex', 'hooks.json')),
  gemini: (global) => uninstallJson(homeOrCwd(global, '.gemini', 'settings.json'), nestedStrip(stripGrouped)),
  cline: uninstallCline,
  cursor: (global) => uninstallJson(homeOrCwd(global, '.cursor', 'hooks.json'), nestedStrip(stripFlat), {
    dropWhen: (cfg) => Object.keys(cfg).every((k) => k === 'version'),
  }),
  windsurf: (global) => uninstallJson(global ? path.join(os.homedir(), '.codeium', 'windsurf', 'hooks.json') : path.join(process.cwd(), '.windsurf', 'hooks.json'), nestedStrip(stripFlat)),
  copilot: uninstallCopilot,
  aider(global) {
    const file = homeOrCwd(global, '.aider.conf.yml');
    if (!fs.existsSync(file)) return { file, changed: false, removed: 0 };
    const text = readSettingsText(file);
    if (!AIDER_BLOCK_RE.test(text)) return { file, changed: false, removed: 0 };
    const next = text.replace(AIDER_BLOCK_RE, '');
    if (!next.trim()) fs.rmSync(file, { force: true });
    else writeFileAtomic(file, next);
    return { file, changed: true, removed: 1 };
  },
  'qwen-code': (global) => uninstallJson(homeOrCwd(global, '.qwen', 'settings.json'), nestedStrip(stripGrouped)),
  qoder: (global) => uninstallJson(homeOrCwd(global, '.qoder', 'settings.json'), nestedStrip(stripGrouped)),
  antigravity: (global) => uninstallJson(antigravityHookFile(global), stripAntigravity),
  crush(global) {
    const { rc, json } = crushHookFiles(global);
    let removed = 0;
    let changed = false;
    let last = rc[0];
    for (const file of rc) {
      if (!fs.existsSync(file)) continue;
      const lines = readSettingsText(file).split('\n');
      const kept = lines.filter((l) => !(/^\s*hook\s+add\b/.test(l) && NOFLY_ANY_HOOK_RE.test(l)));
      if (kept.length === lines.length) continue;
      removed += lines.length - kept.length;
      changed = true;
      last = file;
      const next = kept.join('\n').replace(/\s+$/, '');
      if (!next.trim()) fs.rmSync(file, { force: true });
      else writeFileAtomic(file, `${next}\n`);
    }
    for (const file of json) {
      const res = uninstallJson(file, nestedStrip(stripFlat));
      removed += res.removed;
      if (res.changed) {
        changed = true;
        last = file;
      }
    }
    return { file: last, changed, removed };
  },
  kimi() {
    const file = kimiConfigFile();
    if (!fs.existsSync(file)) return { file, changed: false, removed: 0 };
    const text = readSettingsText(file);
    const ours = kimiHookBlocks(text).filter((b) => NOFLY_ANY_HOOK_RE.test(b.body));
    if (!ours.length) return { file, changed: false, removed: 0 };
    const drop = new Set(ours.flatMap((b) => Array.from({ length: b.end - b.start }, (_, k) => b.start + k)));
    const kept = text.split('\n').filter((_, i) => !drop.has(i)).join('\n').replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '');
    if (!kept.trim()) fs.rmSync(file, { force: true });
    else writeFileAtomic(file, `${kept}\n`);
    return { file, changed: true, removed: ours.length };
  },
  droid(global) {
    const files = droidHookFiles(homeOrCwd(global, '.factory'));
    let removed = 0;
    let changed = false;
    for (const file of files) {
      const res = uninstallJson(file, path.basename(file) === 'hooks.json' ? (cfg) => stripEvents(cfg, stripGrouped) : nestedStrip(stripGrouped));
      removed += res.removed;
      changed ||= res.changed;
    }
    return { file: files[2], changed, removed };
  },
  augment(global) {
    const base = homeOrCwd(global, '.augment');
    const isOurs = (h) => AUGMENT_SCRIPT_RE.test(String(h?.command ?? ''));
    const strip = (list) => {
      let removed = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const g = list[i];
        if (!Array.isArray(g?.hooks)) continue;
        const kept = g.hooks.filter((h) => !isOurs(h));
        removed += g.hooks.length - kept.length;
        if (!kept.length) list.splice(i, 1);
        else if (kept.length !== g.hooks.length) g.hooks = kept;
      }
      return removed;
    };
    const res = uninstallJson(path.join(base, 'settings.json'), nestedStrip(strip));
    let scripts = 0;
    for (const [, verb] of AUGMENT_EVENTS) scripts += removeOwned(augmentScript(base, verb), (t) => NOFLY_ANY_HOOK_RE.test(t));
    return { ...res, changed: res.changed || scripts > 0, removed: res.removed + scripts };
  },
  kiro(global) {
    const file = homeOrCwd(global, '.kiro', 'hooks', 'nofly.json');
    const removed = removeOwned(file, (t) => NOFLY_ANY_HOOK_RE.test(t));
    return { file, changed: removed > 0, removed };
  },
  goose(global) {
    const dir = homeOrCwd(global, '.agents', 'plugins', 'nofly');
    const hooks = path.join(dir, 'hooks', 'hooks.json');
    const removed = removeOwned(hooks, (t) => NOFLY_ANY_HOOK_RE.test(t)) + removeOwned(path.join(dir, 'plugin.json'), (t) => /"name"\s*:\s*"nofly"/.test(t));
    for (const d of [path.join(dir, 'hooks'), dir]) {
      try {
        if (fs.existsSync(d) && !fs.readdirSync(d).length) fs.rmdirSync(d);
      } catch {
      }
    }
    return { file: hooks, changed: removed > 0, removed };
  },
  opencode(global) {
    const file = global ? path.join(os.homedir(), '.config', 'opencode', 'plugins', 'nofly.js') : path.join(process.cwd(), '.opencode', 'plugins', 'nofly.js');
    const removed = removeOwned(file, (t) => PLUGIN_MARK_RE.test(t));
    return { file, changed: removed > 0, removed };
  },
  amp(global) {
    const file = global ? path.join(ampConfigDir(), 'plugins', 'nofly.ts') : path.join(process.cwd(), '.amp', 'plugins', 'nofly.ts');
    const removed = removeOwned(file, (t) => PLUGIN_MARK_RE.test(t));
    return { file, changed: removed > 0, removed };
  },
};

function removeOwned(file, owned) {
  let text = null;
  try {
    text = readRegularText(file);
  } catch {
    return 0;
  }
  if (!owned(text)) return 0;
  fs.rmSync(file, { force: true });
  return 1;
}
