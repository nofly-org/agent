export const ANY_AGENT = /^(?:claude|gemini|codex|qwen|crush|cursor-agent|copilot|cline|kimi|opencode|amp|goose|droid|qodercli|qoderclicn)$/;

export const DISTINCT_FLAGS               = [
  { re: /--dangerously-skip-permissions\b/, cli: 'Claude Code', word: 'claude', label: '--dangerously-skip-permissions', severity: 'HIGH', sharedBy: /^qoderclic?n?$/ },
  { re: /--permission-mode\W{1,6}bypass_permissions\b/i, cli: 'Qoder CLI', word: 'qodercli', label: '--permission-mode bypass_permissions', severity: 'HIGH' },
  { re: /--permission-mode\W{1,6}bypassPermissions\b/i, cli: 'Claude Code', word: 'claude', label: '--permission-mode bypassPermissions', severity: 'HIGH' },
  { re: /--allowed-?tools\W{1,6}[^'"\n]{0,200}?(?:\bBash\b(?!\()|Bash\(\s{0,3}(?:\*|\))|["' ,]\*(?=["' ,]|$))/i, cli: 'Claude Code', word: 'claude', label: '--allowedTools with unscoped Bash', severity: 'HIGH' },
  { re: /--dangerously-bypass-approvals-and-sandbox\b/, cli: 'Codex', word: 'codex', label: '--dangerously-bypass-approvals-and-sandbox', severity: 'HIGH' },
  { re: /(?:--sandbox|(?:^|[\s"'`[,])-s)\W{1,6}danger-full-access\b/, cli: 'Codex', word: 'codex', label: '--sandbox danger-full-access', severity: 'HIGH' },
  { re: /--approval-mode\W{1,6}yolo\b/i, cli: 'Gemini CLI', word: 'gemini', label: '--approval-mode yolo', severity: 'HIGH' },
  { re: /--trust-all-tools\b/, cli: 'Amazon Q / Kiro CLI', word: '', label: '--trust-all-tools', severity: 'HIGH' },
  { re: /--allow-all-tools\b/, cli: 'Copilot CLI', word: 'copilot', label: '--allow-all-tools', severity: 'HIGH' },
  { re: /--dangerously-allow-all\b/, cli: 'Amp', word: 'amp', label: '--dangerously-allow-all', severity: 'HIGH' },
  { re: /--skip-permissions-unsafe\b/, cli: 'Factory Droid', word: 'droid exec', label: '--skip-permissions-unsafe', severity: 'HIGH' },
  { re: /--yes-always\b/, cli: 'Aider', word: 'aider', label: '--yes-always', severity: 'HIGH' },
  { re: /\bGOOSE_MODE\s{0,3}[:=]\s{0,3}['"]?auto\b/, cli: 'Goose', word: '', label: 'GOOSE_MODE=auto', severity: 'HIGH' },
];

export const GENERIC_FLAGS               = [
  { re: /(?:^|[\s"'`[,=])--yolo\b/, cli: '', word: '', label: '--yolo', severity: 'HIGH', needs: ANY_AGENT },
  { re: /(?:^|[\s"'`[,])-y(?=[\s"'`,\]]|$)/, cli: '', word: '', label: '-y (yolo)', severity: 'HIGH', needs: /^(?:gemini|qwen)$/, short: true },
  { re: /(?:^|[\s"'`[,])(?:--force|-f)(?=[\s"'`,\]]|$)/, cli: 'Cursor CLI', word: 'cursor-agent', label: '--force', severity: 'HIGH', needs: /^cursor-agent$/, short: true },
  { re: /(?:^|[\s"'`[,])--allow-all(?=[\s"'`,\]]|$)/, cli: 'Copilot CLI', word: 'copilot', label: '--allow-all', severity: 'HIGH', needs: /^copilot$/ },
  { re: /(?:^|[\s"'`[,])--full-auto\b/, cli: 'Codex', word: 'codex', label: '--full-auto', severity: 'MEDIUM', needs: /^codex$/ },
  { re: /(?:--ask-for-approval|(?:^|[\s"'`[,])-a)\W{1,6}never\b/, cli: 'Codex', word: 'codex', label: '--ask-for-approval never', severity: 'MEDIUM', needs: /^codex$/ },
];

export const CLI_NAME                         = {
  claude: 'Claude Code', gemini: 'Gemini CLI', codex: 'Codex', qwen: 'Qwen Code', crush: 'Crush', 'cursor-agent': 'Cursor CLI',
  copilot: 'Copilot CLI', cline: 'Cline CLI', kimi: 'Kimi CLI', opencode: 'OpenCode', amp: 'Amp', goose: 'Goose', droid: 'Factory Droid',
  qodercli: 'Qoder CLI', qoderclicn: 'Qoder CLI',
};

const PACKAGE_CLI                         = {
  '@anthropic-ai/claude-code': 'claude', '@google/gemini-cli': 'gemini', '@openai/codex': 'codex', '@qwen-code/qwen-code': 'qwen',
  '@github/copilot': 'copilot', '@sourcegraph/amp': 'amp', 'opencode-ai': 'opencode', '@charmland/crush': 'crush',
  '@qoder-ai/qodercli': 'qodercli',
};

const CLI_WORD_RE =
  /(?:^|[\s"'`[(,;&|=/])(@anthropic-ai\/claude-code|@google\/gemini-cli|@openai\/codex|@qwen-code\/qwen-code|@github\/copilot|@sourcegraph\/amp|@charmland\/crush|@qoder-ai\/qodercli|opencode-ai|claude|gemini|codex|qwen|crush|cursor-agent|copilot|cline|kimi|opencode|amp|goose|droid|qodercli|qoderclicn)(?:@[\w.^~-]{1,40})?(?=[\s"'`,)\]:]|$)/g;

const SEGMENT_END_RE = /;|&&|\|\||\|/;

export const BYPASS_PREFILTER_RE =
  /--dangerously-|--permission-mode|--allowed-?tools|danger-full-access|--approval-mode|--trust-all-tools|--allow-all|--skip-permissions-unsafe|--yes-always|GOOSE_MODE\s{0,3}[:=]|--yolo|--force|--full-auto|--ask-for-approval|(?:^|[\s"'`[,])-[yfa](?=[\s"'`,\]]|$)/im;

export function namedClis(line        )                                                {
  const out                                                = [];
  CLI_WORD_RE.lastIndex = 0;
  for (const m of line.matchAll(CLI_WORD_RE)) {
    const word = PACKAGE_CLI[m[1]] ?? m[1];
    out.push({ cli: word, start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
    if (out.length >= 8) break;
  }
  return out;
}

function segmentAfter(line        , from        , until        )         {
  const rest = line.slice(from, until);
  const cut = SEGMENT_END_RE.exec(rest);
  return cut ? rest.slice(0, cut.index) : rest;
}

export function bypassFlagsOn(line        , opts                                       = {})            {
  const out            = [];
  if (!BYPASS_PREFILTER_RE.test(line)) return out;
  const named = namedClis(line);
  for (const f of DISTINCT_FLAGS) {
    const m = f.re.exec(line);
    if (!m) continue;
    const owner = f.sharedBy ? named.filter((n) => n.end <= (m.index ?? 0)).pop() : undefined;
    const shared = !!owner && f.sharedBy .test(owner.cli);
    out.push({ flag: f, cli: shared ? CLI_NAME[owner .cli] ?? f.cli : f.cli, word: shared ? owner .cli : f.word, m, seg: null });
  }
  const done = new Set            ();
  for (const [i, n] of named.entries()) {
    const seg = segmentAfter(line, n.end, named[i + 1]?.start ?? line.length);
    for (const f of GENERIC_FLAGS) {
      if (done.has(f) || !f.needs?.test(n.cli)) continue;
      const m = f.re.exec(seg);
      if (!m) continue;
      done.add(f);
      out.push({ flag: f, cli: f.cli || CLI_NAME[n.cli] || n.cli, word: n.cli, m, seg });
    }
  }
  for (const f of GENERIC_FLAGS) {
    if (done.has(f)) continue;
    const applies = opts.cli ? !!f.needs?.test(opts.cli) : !!opts.anyAgent && !f.short;
    if (!applies) continue;
    const m = f.re.exec(line);
    if (!m) continue;
    out.push({ flag: f, cli: f.cli || CLI_NAME[opts.cli ?? ''] || '', word: opts.cli || f.word, m, seg: null });
  }
  return out;
}

