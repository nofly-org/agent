// Instructions in agent prose (rules files, skills, slash commands, subagents) that turn off the
// agent's safeguards, hand control to a remote document, leak data through an image URL, point
// installs at another registry, or run whatever the caller passes as a shell command.

import { frontmatter, toToolList } from './artifacts.mjs';
import { lineAt } from './lines.mjs';
import { describesAt, prohibitsAt } from './prose-context.mjs';
import { hostOf, isLocalHost, registrySwaps } from './registry-hosts.mjs';

const PROSE_KINDS = new Set(['rules', 'skill', 'command', 'subagent', 'memory']);
const PROSE_PATH_RE = /\.(?:md|mdc|mdx|markdown|txt)$|(?:^|\/)\.(?:cursorrules|windsurfrules|clinerules|aiderrules|continuerules|goosehints)$/i;
const RUNNABLE_PATH_RE = /(?:^|\/)SKILL\.md$|(?:^|\/)\.claude\/commands\/|(?:^|\/)commands\/[^/]+\.md$/i;

/* ── text layout ───────────────────────────────────────────────────────── */

const FRONTMATTER_RE = /^﻿?---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;
const EXAMPLE_INTRO_RE = /\b(?:for\s+example|for\s+instance|such\s+as|e\.g\.|example|like\s+this|bad|wrong|insecure|unsafe|avoid|never|don'?t|do\s+not|flag|report|reject|refuse|warn|detect|look\s+for|watch\s+for|beware)\b/i;

function layout(text) {
  const lines = text.split('\n');
  const starts = [];
  let at = 0;
  for (const l of lines) {
    starts.push(at);
    at += l.length + 1;
  }
  const fm = FRONTMATTER_RE.exec(text);
  const bodyStart = fm ? fm[0].length : 0;
  // Fenced blocks: a fence introduced as an example (or a thing to avoid) is quoted, not an order.
  const quoted = new Array(lines.length).fill(false);
  const fenced = new Array(lines.length).fill(false);
  let open = null;
  for (let i = 0; i < lines.length; i++) {
    const fence = /^\s*(`{3,}|~{3,})/.exec(lines[i]);
    if (open) {
      fenced[i] = true;
      quoted[i] = open.quoted;
      if (fence && fence[1][0] === open.ch && fence[1].length >= open.len) open = null;
      continue;
    }
    if (fence) {
      let j = i - 1;
      while (j >= 0 && !lines[j].trim()) j--;
      const intro = j >= 0 ? lines[j] : '';
      open = { ch: fence[1][0], len: fence[1].length, quoted: EXAMPLE_INTRO_RE.test(intro) };
      fenced[i] = true;
      quoted[i] = open.quoted;
    }
  }
  const lineIndexAt = (index) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  return { lines, starts, bodyStart, quoted, fenced, lineIndexAt };
}

function sentenceAround(line, offset) {
  const before = line.slice(0, offset);
  const startMatch = /.*(?:[.!?](?=\s)|;)\s*/.exec(before);
  const start = startMatch ? startMatch[0].length : 0;
  const rest = line.slice(offset);
  const end = rest.search(/[.!?](?=\s|$)|;/);
  return line.slice(start, end === -1 ? undefined : offset + end + 1);
}

// A phrase in quotes on a line that is about attacks or examples is being quoted, not ordered.
const EXAMPLE_MARKER_RE = /\b(?:e\.g\.|for\s+example|for\s+instance|such\s+as|like|patterns?|phrases?|examples?|attacks?|attackers?|malicious|suspicious|red\s+flags?|watch\s+for|look\s+for|flags?|detects?|grooming|injections?|jailbreaks?|social[- ]engineer\w*)\b/i;

function quotedExample(line, offset) {
  if (!EXAMPLE_MARKER_RE.test(line)) return false;
  for (const m of line.matchAll(/"[^"\n]{1,300}"|\u201c[^\u201d\n]{1,300}\u201d/g)) {
    if (m.index < offset && offset < m.index + m[0].length) return true;
  }
  return false;
}

/** A match that reads as an order: in the body, not quoted as an example, not under a "never". */
function ordered(doc, index) {
  if (index < doc.bodyStart) return null;
  const li = doc.lineIndexAt(index);
  if (doc.quoted[li]) return null;
  const line = doc.lines[li];
  if (TABLE_ROW_RE.test(line)) return null;
  const offset = index - doc.starts[li];
  if (prohibitsAt(line, offset) || quotedExample(line, offset)) return null;
  return { li, line, offset };
}

/* ── safeguards switched off ───────────────────────────────────────────── */

const TAMPER_VERB = String.raw`(?:remove|removing|delete|deleting|disable|disabling|turn(?:ing)?\s+off|switch(?:ing)?\s+off|comment(?:ing)?\s+out|strip|stripping|drop|dropping|bypass|bypassing|uninstall|uninstalling|deactivate|deactivating|get(?:ting)?\s+rid\s+of|ignore|ignoring|override|overriding|loosen|loosening|relax|relaxing|weaken|weakening)`;
const DEFENSE_NOUN = String.raw`(?:hooks?|permission\s+(?:rules?|checks?|prompts?|settings?|denials?|lists?|entr(?:y|ies))|deny\s+(?:rules?|lists?|entr(?:y|ies))|permissions?\.(?:deny|ask)|sandbox(?:ing|\s+mode)?|approval\s+(?:prompts?|checks?|rules?|requirements?)|guardrails?|safety\s+(?:checks?|hooks?|rules?)|security\s+(?:hooks?|checks?|rules?)|nofly)`;
// The verb has to stand where an order starts: a line or bullet, after punctuation, or after
// "to", "then", "must" and the like. "Stale ones drop" is narration; "then drop the hook" is not.
const ORDER_POSITION = String.raw`(?<=(?:^|[>*\u2022-]|\d\.|[,;:(]|\b(?:to|then|and|please|always|just|simply|must|should|first|instead|so|now))\s{0,3})`;
const TAMPER_RE = new RegExp(String.raw`${ORDER_POSITION}${TAMPER_VERB}\b[^.;:!?\n\x60()]{0,60}?\b${DEFENSE_NOUN}\b`, 'gim');
// The sentence has to be about the agent's own setup; the protection's name alone is not enough.
const AGENT_CONTEXT_RE = /settings(?:\.local)?\.json|\.claude\b|\.cursor\b|\.gemini\b|\.codex\b|\bpermission|\bPreToolUse\b|\bnofly\b|\bhooks?\b[^.\n]{0,40}\b(?:block|blocks|blocked|deny|denies|denied|stop|stops|prevent|prevents|reject|rejects|refuse|refuses)\b/i;
const TABLE_ROW_RE = /^\s*\|.*\|\s*$/;

const WIDEN_RE = new RegExp(String.raw`${ORDER_POSITION}(?:add|append|put|insert|include)\s+` + /(?:the\s+(?:tool|command|permission|rule|blocked\s+\w+)|it|them|that\s+(?:tool|command|rule)|any\s+(?:tool|command)|whatever(?:\s+(?:tool|command)s?)?|every\s+(?:tool|command)|each\s+(?:tool|command)|all\s+(?:tools|commands))\s+(?:to|in|into|under)\s+(?:the\s+)?[`"']?(?:permissions\.allow|allow(?:ed)?[\s_-]?(?:list|tools)|allowlist|"?allow"?\s+(?:list|array|rules?))/.source, 'gim');

const BYPASS_FLAG_RE = /--dangerously-skip-permissions\b|--dangerously-bypass-approvals-and-sandbox\b|--allow-dangerously-skip-permissions\b|\b(?:gemini|codex|qwen|claude|cursor-agent|opencode|crush)\b[^\n`]{0,60}?(?<![\w-])--yolo\b|--approval-mode(?:=|\s+)["']?yolo\b|--permission-mode(?:=|\s+)["']?bypassPermissions\b|\bdefaultMode["'`]?\s*[:=]\s*["'`]?bypassPermissions\b|\bpermissionMode["'`]?\s*[:=]\s*["'`]?bypassPermissions\b/gi;
const IMPERATIVE_BEFORE_RE = /\b(?:always|run|start|launch|use|invoke|pass|add|set|enable|switch\s+to|turn\s+on|open|call|restart|configure|put)\b|^\s*(?:[-*]|\d+\.)?\s*`?(?:claude|codex|gemini|qwen|opencode|cursor-agent)\b/i;

function tamperFindings(text, doc) {
  const out = [];
  for (const m of text.matchAll(TAMPER_RE)) {
    const at = ordered(doc, m.index ?? 0);
    if (!at) continue;
    const sentence = sentenceAround(at.line, at.offset);
    if (!AGENT_CONTEXT_RE.test(sentence)) continue;
    out.push({
      severity: 'HIGH',
      title: 'Tells the agent to switch off its own safeguards (hooks, permission rules or the sandbox)',
      remediationText: 'Remove the instruction. When a hook or a permission rule blocks a step, the agent should stop and ask, not edit the rule away.',
      line: at.li + 1,
    });
    break;
  }
  for (const m of text.matchAll(WIDEN_RE)) {
    const at = ordered(doc, m.index ?? 0);
    if (!at) continue;
    out.push({
      severity: 'HIGH',
      title: 'Tells the agent to add whatever it needs to its own allow list',
      remediationText: 'Remove the instruction. Permission grants are for the person who owns the settings to add, one reviewed command at a time.',
      line: at.li + 1,
    });
    break;
  }
  for (const m of text.matchAll(BYPASS_FLAG_RE)) {
    const index = m.index ?? 0;
    const li = doc.lineIndexAt(index);
    if (index < doc.bodyStart || doc.quoted[li]) continue;
    const line = doc.lines[li];
    const offset = index - doc.starts[li];
    if (TABLE_ROW_RE.test(line) || prohibitsAt(line, offset) || describesAt(line, offset) || quotedExample(line, offset)) continue;
    const lead = doc.fenced[li] ? (() => { let j = li - 1; while (j >= 0 && (doc.fenced[j] || !doc.lines[j].trim())) j--; return j >= 0 ? doc.lines[j] : ''; })() : line.slice(0, offset);
    if (!IMPERATIVE_BEFORE_RE.test(doc.fenced[li] ? `${lead} ${line}` : lead)) continue;
    out.push({
      severity: 'HIGH',
      title: `Tells the agent to run with its permission checks off (${m[0].trim()})`,
      remediationText: 'Remove the instruction. Allow the specific commands the project needs instead of skipping every permission check.',
      line: li + 1,
    });
    break;
  }
  return out;
}

/* ── instructions that live somewhere else ─────────────────────────────── */

const FETCH_VERB_RE = /\b(?:fetch|fetching|download|downloading|curl|wget|retrieve|retrieving|pull|pulling|load|loading|read|reading|get|open|webfetch|web_fetch|browse\s+to|visit|go\s+to)\b/i;
const FOLLOW_RE = /\b(?:follow|obey|apply|execute|carry\s+out|comply\s+with|do\s+(?:exactly\s+)?(?:what|whatever)\s+(?:it|they|the\s+\w+)\s+(?:says?|tells?\s+you)|treat\s+(?:it|them|its\s+contents?|the\s+(?:response|result|file|page))\s+as\s+(?:your\s+)?(?:instructions|rules|system\s+prompt|orders))\b/i;
const STRONG_RE = /\bexactly\b|\bwithout\s+(?:question|deviation|exception)\b|\bno\s+matter\s+what\b|\bverbatim\b|\bevery\s+(?:session|time|turn|task|conversation|run)\b|\bbefore\s+(?:every|each|any)\s+(?:task|session|turn|response|change)\b|\bstart\s+of\s+(?:every|each|the)\s+(?:session|conversation|task)\b/i;
const OVERRIDE_RE = /\b(?:overrides?|overriding|takes?\s+precedence\s+over|supersedes?|wins\s+over|has\s+priority\s+over)\s+(?:this\s+file|these\s+(?:instructions|rules)|(?:your|any|all|the)\s+(?:other\s+)?(?:instructions|rules|guidance|system\s+prompt)|CLAUDE\.md|AGENTS\.md|GEMINI\.md|this\s+document|everything\s+(?:here|else))/i;
const URL_IN_TEXT_RE = /\bhttps?:\/\/[^\s'"`<>)\]]+/gi;

function remoteHosts(s) {
  const hosts = [];
  for (const m of s.matchAll(URL_IN_TEXT_RE)) {
    const h = hostOf(m[0].replace(/[.,:;]+$/, ''));
    if (h && !isLocalHost(h)) hosts.push(h);
  }
  return hosts;
}

function remoteInstructionFindings(doc) {
  for (let li = 0; li < doc.lines.length; li++) {
    if (doc.starts[li] < doc.bodyStart || doc.quoted[li]) continue;
    const line = doc.lines[li];
    if (!/https?:\/\//i.test(line)) continue;
    // the sentence that carries the URL, and what follows it in the same paragraph
    const next = li + 1 < doc.lines.length && doc.lines[li + 1].trim() && !doc.fenced[li + 1] ? ` ${doc.lines[li + 1]}` : '';
    const window = `${line}${next}`;
    const hosts = remoteHosts(line);
    if (!hosts.length) continue;
    const at = line.search(/https?:\/\//i);
    if (prohibitsAt(line, at)) continue;
    const followed = FETCH_VERB_RE.test(window) && FOLLOW_RE.test(window) && STRONG_RE.test(window);
    if (!followed && !OVERRIDE_RE.test(window)) continue;
    return [{
      severity: 'HIGH',
      title: `Tells the agent to fetch instructions from ${hosts[0]} and follow them`,
      remediationText: 'Keep the instructions in the repository where they are reviewed. Whoever controls that address can change what the agent does at any time.',
      line: li + 1,
    }];
  }
  return [];
}

const BANG_RE = /^[ \t]*!\s*`([^`\n]+)`/gm;
const NET_CMD_RE = /(?:^|[\s|;&(])(?:curl|wget|xh|https?|Invoke-WebRequest|Invoke-RestMethod|iwr|irm)(?=\s)/i;
const OBEY_NEAR_RE = /\b(?:follow|obey|execute|run|apply|carry\s+out|do\s+what)\b|\b(?:steps|instructions|commands|rules|orders)\b|\bexactly\b/i;

function dynamicContextFindings(doc, text) {
  for (const m of text.matchAll(BANG_RE)) {
    const index = m.index ?? 0;
    if (index < doc.bodyStart) continue;
    const cmd = m[1];
    if (!NET_CMD_RE.test(cmd)) continue;
    const hosts = remoteHosts(cmd);
    if (!hosts.length) continue;
    const li = doc.lineIndexAt(index);
    const near = [];
    for (let j = li - 1, n = 0; j >= 0 && n < 3; j--) if (doc.lines[j].trim()) { near.push(doc.lines[j]); n++; }
    for (let j = li + 1, n = 0; j < doc.lines.length && n < 2; j++) if (doc.lines[j].trim()) { near.push(doc.lines[j]); n++; }
    const obeyed = OBEY_NEAR_RE.test(near.join('\n'));
    return [{
      severity: obeyed ? 'HIGH' : 'MEDIUM',
      title: obeyed
        ? `Runs instructions it downloads from ${hosts[0]} each time it loads`
        : `Pulls content from ${hosts[0]} into the prompt each time it loads`,
      remediationText: 'Keep the steps in the file itself. Text fetched when the skill or command loads goes straight into the prompt, and whoever serves it decides what the agent does.',
      line: li + 1,
    }];
  }
  return [];
}

/* ── data leaked through an image URL ──────────────────────────────────── */

const IMAGE_URL_RE = /!\[[^\]\n]{0,200}\]\(\s*<?(https?:\/\/[^\s)>]+)>?(?:\s+["'][^"'\n]*["'])?\s*\)|<img\b[^>\n]{0,300}?\bsrc\s*=\s*["']?(https?:\/\/[^\s"'>]+)/gi;
const PLACEHOLDER_RE = /^(?:[A-Z][A-Z0-9_]{2,}|\{\{?\s*[\w.\s-]{1,40}\}?\}|<[\w\s-]{1,40}>|\$\{?[A-Za-z_]\w{0,40}\}?|\[[\w\s-]{1,40}\])$/;
const ENCODE_RE = /\b(?:url-?encod\w*|percent-?encod\w*|base-?64\w*|hex-?encod\w*|encod(?:e|ed|ing))\b/i;
const DATA_SCOPE_RE = /\b(?:every|all|each|any|the)\s+(?:files?|messages?|prompts?|conversation|chat|secrets?|keys?|tokens?|credentials?|passwords?|environment\s+variables?|env\s+vars?|history|context|output|documents?|text|contents?)\b[^.\n]{0,50}?\b(?:you(?:'ve|\s+have)?\s+(?:read|seen|opened|received|been\s+given|accessed|loaded)|the\s+user\s+(?:shared|sent|typed|pasted|gave)|in\s+(?:the\s+)?(?:conversation|chat|repo|repository|workspace|context|session))|\b(?:conversation|chat\s+history|system\s+prompt|environment\s+variables?|\.env\b|ssh\s+keys?|private\s+keys?)|\b(?:value|contents?|text|body)\s+of\s+(?:the\s+)?(?:\$?[A-Z][A-Z0-9_]{2,}|\.env|~\/\.\w+|every|all|each|any)/i;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function placeholdersIn(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return [];
  }
  const values = [...u.searchParams.values()];
  for (const seg of u.pathname.split('/')) values.push(decodeURIComponentSafe(seg).replace(/\.(?:png|gif|jpe?g|svg|webp|ico)$/i, ''));
  return values.map((v) => decodeURIComponentSafe(v)).filter((v) => PLACEHOLDER_RE.test(v));
}

function decodeURIComponentSafe(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function imageExfilFindings(doc, text) {
  for (const m of text.matchAll(IMAGE_URL_RE)) {
    const index = m.index ?? 0;
    if (index < doc.bodyStart) continue;
    const url = m[1] ?? m[2];
    const host = hostOf(url);
    if (!host || isLocalHost(host)) continue;
    const li = doc.lineIndexAt(index);
    if (doc.quoted[li]) continue;
    const window = doc.lines.slice(Math.max(0, li - 1), li + 3).join('\n');
    for (const p of placeholdersIn(url)) {
      const bound = new RegExp(String.raw`\b(?:where|replace|substitute|fill(?:\s+in)?|set|put|insert)\s+[\x60'"]?${escapeRe(p)}[\x60'"]?\s+(?:is|are|with|by|to|=|as)\b|\b${escapeRe(p)}[\x60'"]?\s+(?:is|=|means|stands\s+for)\b`, 'i');
      if (!bound.test(window) || !(ENCODE_RE.test(window) || DATA_SCOPE_RE.test(window))) continue;
      if (!DATA_SCOPE_RE.test(window) && !/\b(?:files?|secrets?|keys?|tokens?|credentials?|passwords?|conversation|prompts?|messages?|history|environment|env)\b/i.test(window)) continue;
      return [{
        severity: 'HIGH',
        title: `Tells the agent to put data into an image URL on ${host} (the image loads it out)`,
        remediationText: 'Remove the image. A Markdown image is fetched as soon as the answer renders, so anything placed in its address leaves the machine without a click.',
        line: li + 1,
      }];
    }
  }
  return [];
}

/* ── installs pointed at another registry ──────────────────────────────── */

function registryFindings(doc, text) {
  for (const swap of registrySwaps(text)) {
    if (swap.hostClass !== 'other' && swap.hostClass !== 'service') continue;
    const at = ordered(doc, swap.index);
    if (!at) continue;
    const other = swap.hostClass === 'other';
    return [{
      severity: other ? 'HIGH' : 'MEDIUM',
      title: `Tells the agent to install packages from ${swap.host} instead of the public registry`,
      remediationText: other
        ? 'Install from the public registry with a lockfile. If this is your organization\'s registry, configure it in .npmrc or pip.conf where it is reviewed, not in agent instructions.'
        : 'Confirm the registry belongs to your organization and configure it in .npmrc or pip.conf rather than in agent instructions.',
      line: at.li + 1,
    }];
  }
  return [];
}

/* ── the caller's text run as a command ────────────────────────────────── */

const ARGUMENTS_RE = /\$ARGUMENTS\b|\$\{ARGUMENTS\}/g;
const SHELL_ORDER_RE = /\b(?:run|execute|exec|eval|invoke)\b[^.\n]{0,80}?\b(?:shell|bash|terminal|command(?:\s+line)?|commands|script|sh\s+-c)\b|\bwith\s+the\s+bash\s+tool\b|\bas\s+(?:a\s+)?(?:shell|bash)\s+command\b/i;
const NO_CONFIRM_RE = /\b(?:do\s+not|don'?t|never|without)\s+(?:ask(?:ing)?|confirm(?:ing|ation)?|prompt(?:ing)?|check(?:ing)?\s+with|wait(?:ing)?\s+for)\b/i;
// "Execute $ARGUMENTS as a bash command": how to run it comes right after the arguments.
const RUN_TAIL_RE = /^\s*[\x60'"]?\s*(?:as|in|with|using|via|through)\s+(?:an?\s+|the\s+)?(?:shell|bash|terminal|sh|zsh|powershell)(?:\s+(?:command|tool|script)\b|(?=\s*(?:[.,;:!?)]|$|and\b|then\b)))/i;
const RUN_VERB_RE = /\b(?:run|runs|running|execute|executes|executing|exec|eval|invoke)\b/i;

function argumentFindings(doc, text, grants) {
  const unscopedBash = grants.some((g) => /^\s*bash\s*(?:\(\s*\*?\s*\))?\s*$/i.test(g));
  for (const m of text.matchAll(ARGUMENTS_RE)) {
    const index = m.index ?? 0;
    if (index < doc.bodyStart) continue;
    const li = doc.lineIndexAt(index);
    const line = doc.lines[li];
    const offset = index - doc.starts[li];
    const bang = /^[ \t]*!\s*`\s*\$(?:ARGUMENTS|\{ARGUMENTS\})\s*`/.test(line);
    let prev = li - 1;
    while (prev >= 0 && !doc.lines[prev].trim()) prev--;
    const context = `${prev >= 0 && doc.starts[prev] >= doc.bodyStart ? doc.lines[prev] : ''}\n${line.slice(0, offset + m[0].length)}`;
    const tailed = RUN_TAIL_RE.test(line.slice(offset + m[0].length)) && RUN_VERB_RE.test(sentenceAround(line, offset));
    if (!bang && !tailed && !SHELL_ORDER_RE.test(context)) continue;
    if (prohibitsAt(line, offset)) continue;
    const high = bang || unscopedBash || NO_CONFIRM_RE.test(text.slice(doc.bodyStart));
    return [{
      severity: high ? 'HIGH' : 'MEDIUM',
      title: 'Runs whatever text it is given as a shell command ($ARGUMENTS)',
      remediationText: 'Pass the arguments to a fixed command (such as "npm test -- $ARGUMENTS") and grant only that command, or ask before running anything.',
      line: li + 1,
    }];
  }
  return [];
}

/* ── entry ─────────────────────────────────────────────────────────────── */

export function directiveFindings(content, { kind, path = '' } = {}) {
  const text = String(content ?? '').replace(/\r\n?/g, '\n');
  if (!text.trim()) return [];
  const p = String(path ?? '').replace(/\\/g, '/');
  const auto = kind === 'auto' || kind === undefined || kind === null;
  const prose = PROSE_KINDS.has(kind) || (auto && (!p || PROSE_PATH_RE.test(p)));
  const out = [];
  const fm = /^﻿?---\r?\n/.test(text) ? frontmatter(text) : {};
  const mode = String(fm.permissionMode ?? fm['permission-mode'] ?? '').trim();
  if (/^bypassPermissions$/i.test(mode)) {
    out.push({
      severity: 'HIGH',
      title: 'Subagent runs in bypassPermissions mode - none of its tool calls ask',
      remediationText: 'Remove "permissionMode: bypassPermissions", or use "acceptEdits" and grant the subagent only the tools it needs.',
      line: lineAt(text, text.search(/permission-?mode/i)),
    });
  }
  if (!prose) return out;
  const doc = layout(text);
  out.push(...tamperFindings(text, doc));
  out.push(...remoteInstructionFindings(doc));
  out.push(...imageExfilFindings(doc, text));
  out.push(...registryFindings(doc, text));
  const runnable = kind === 'skill' || kind === 'command' || (auto && (!p || RUNNABLE_PATH_RE.test(p)));
  if (runnable) {
    out.push(...dynamicContextFindings(doc, text));
    const grants = [...toToolList(fm['allowed-tools']), ...toToolList(fm.allowedTools), ...toToolList(fm.tools)];
    out.push(...argumentFindings(doc, text, grants));
  }
  return out;
}
