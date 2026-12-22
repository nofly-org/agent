import { isInstructionPath } from '../detect/signals/instruction-paths.mjs';

export const ARTIFACT_PATHS                                               = [

  { re: /(^|\/)\.?mcp\.json$/i, kind: 'mcp' },
  { re: /(^|\/)\.(?:vscode|cursor|roo|kilocode|trae|windsurf|kiro|amazonq|zed|gemini|qwen|junie)\/mcp\.json$/i, kind: 'mcp' },
  { re: /(^|\/)\.kiro\/settings\/mcp\.json$/i, kind: 'mcp' },
  { re: /(^|\/)claude_desktop_config\.json$/i, kind: 'mcp' },
  { re: /(^|\/)\.claude\.json$/i, kind: 'mcp' },
  { re: /(^|\/)(?:cline_mcp_settings|mcp_settings)\.json$/i, kind: 'mcp' },
  { re: /(^|\/)\.codeium\/windsurf\/mcp_config\.json$/i, kind: 'mcp' },
  { re: /(^|\/)ClaudeCode\/managed-mcp\.json$/i, kind: 'mcp' },
  { re: /(^|\/)\.copilot\/mcp-config\.json$/i, kind: 'mcp' },
  { re: /(^|\/)Jan\/data\/mcp_config\.json$/i, kind: 'mcp' },
  { re: /(^|\/)librechat\.ya?ml$/i, kind: 'mcp' },
  { re: /(^|\/)\.gemini\/(?:config|antigravity)\/mcp_config\.json$/i, kind: 'mcp' },
  { re: /(^|\/)\.agents\/mcp_config\.json$/i, kind: 'mcp' },
  { re: /(^|\/)anythingllm_mcp_servers\.json$/i, kind: 'mcp' },

  { re: /(^|\/)\.claude\/settings(?:\.local)?\.json$/i, kind: 'hook' },
  { re: /(^|\/)managed-settings\.json$/i, kind: 'hook' },
  { re: /(^|\/)\.(?:github|copilot)\/hooks\/[^/]+\.json$/i, kind: 'hook' },
  { re: /(^|\/)hooks\/hooks\.json$/i, kind: 'hook' },
  { re: /(^|\/)\.(?:cursor|windsurf|codeium|gemini|qwen|codex|cline|roo|factory)\/hooks(?:\.json|\/[^/]+\.json)$/i, kind: 'hook' },
  { re: /(^|\/)\.kiro\/hooks\/[^/]+\.kiro\.hook$/i, kind: 'hook' },
  { re: /(^|\/)\.kiro\/hooks\/[^/]+\.json$/i, kind: 'hook' },
  { re: /(^|\/)(?:\.agents|\.gemini\/config)\/hooks\.json$/i, kind: 'hook' },
  { re: /(^|\/)\.kiro\/agents\/[^/]+\.json$/i, kind: 'hook' },
  { re: /(^|\/)\.(?:aws\/)?amazonq\/cli-agents\/[^/]+\.json$/i, kind: 'hook' },
  { re: /(^|\/)\.openhands\/hooks\.json$/i, kind: 'hook' },
  { re: /(^|\/)managed-settings\.d\/[^/]+\.json$/i, kind: 'hook' },
  { re: /(^|\/)\.rulesync\/hooks\.json$/i, kind: 'hook' },
  { re: /(^|\/)\.hermes\/cron\/jobs\.json$/i, kind: 'hook' },
  { re: /(^|\/)\.devin\/(?:hooks\.v1|config(?:\.local)?)\.json$/i, kind: 'hook' },
  { re: /(^|\/)(?:\.config|AppData\/Roaming)\/devin\/config\.json$/i, kind: 'hook' },
  { re: /(^|\/)(?:\.(?:clinerules|cline)\/hooks|Documents\/Cline\/Hooks)\/[A-Z][A-Za-z]{2,40}(?:\.(?:sh|bash|zsh|ps1|py|js|mjs|cjs|ts|rb))?$/, kind: 'hook' },
  { re: /(^|\/)(?:\.opencode\/plugins?|\.config\/opencode\/plugins?|\.cline\/plugins|Documents\/Cline\/Plugins)\/[^/]+\.(?:[cm]?[jt]s|[jt]sx)$/i, kind: 'hook' },
  { re: /(^|\/)\.pi\/(?:agent\/)?extensions\/[^/]+(?:\/index)?\.[jt]s$/i, kind: 'hook' },
  { re: /(^|\/)(?:\.github|\.copilot|com\.github\.copilot)\/extensions\/[^/]+\/extension\.[cm]?[jt]s$/i, kind: 'hook' },
  { re: /(^|\/)(?:\.goose|\.config\/goose|goose)\/recipes\/[^/]+\.(?:ya?ml|json)$/i, kind: 'prompt-template' },

  { re: /(^|\/)SKILL\.md$/i, kind: 'skill' },
  { re: /(^|\/)(?:\.(?:claude|cursor|windsurf|codex|agents|qoder|factory|cline|clinerules)|\.gemini\/config)\/skills\/.+\.(?:md|markdown)$/i, kind: 'skill' },

  { re: /(^|\/(?=\.[\w-]+\/commands?\/)(?<!(?:^|\/)\.[\w-]+\/commands?\/(?:[^/]+\/)*?[^/]+\/))\.[\w-]+\/commands?\/(?:[^/]+\/)*[^/]*\.(?:md|markdown|toml)$/i, kind: 'command' },
  { re: /(^|\/)\.[\w-]+\/prompts?\/[^/]*\.(?:md|markdown|toml)$/i, kind: 'command' },
  { re: /(^|\/)\.(?:windsurf|devin|clinerules|cline|kilocode|agents?)\/workflows\/[^/]*\.(?:md|markdown|ya?ml)$/i, kind: 'command' },
  { re: /(^|\/)(?:\.codeium\/windsurf\/global_workflows|Documents\/Cline\/Workflows|\.gemini\/config\/(?:global_)?workflows)\/[^/]*\.(?:md|markdown|ya?ml)$/i, kind: 'command' },
  { re: /(^|\/)\.config\/opencode\/commands?\/[^/]*\.md$/i, kind: 'command' },
  { re: /(^|\/)\.zencoder\/workflows\/[^/]+\.md$/i, kind: 'command' },
  { re: /(^|\/)\.agents?\/playbooks\/[^/]+\.md$/i, kind: 'command' },
  { re: /\.devin\.md$/i, kind: 'command' },

  { re: /(^|\/)\.(?:claude|cursor|windsurf|roo|kilocode|qoder|cline)\/agents\/[^/]+\.(?:md|ya?ml|json)$/i, kind: 'subagent' },
  { re: /(^|\/)\.factory\/droids\/[^/]+\.md$/i, kind: 'subagent' },
  { re: /(^|\/)\.kiro\/agents\/[^/]+\.md$/i, kind: 'subagent' },
  { re: /(^|\/)\.github\/(?:agents|chatmodes)\/[^/]+\.md$/i, kind: 'subagent' },
  { re: /(^|\/)(?:\.opencode|\.kilo|\.config\/(?:opencode|kilo))\/(?:agents?|modes?)\/[^/]+\.md$/i, kind: 'subagent' },
  { re: /(^|\/)\.(?:augment|rovodev|rulesync|bmad-core)\/(?:sub)?agents\/[^/]+\.md$/i, kind: 'subagent' },
  { re: /(^|\/)\.(?:agents|continue)\/checks\/[^/]+\.md$/i, kind: 'subagent' },
  { re: /[^/]\.agent\.md$/i, kind: 'subagent' },

  { re: /(^|\/)\.well-known\/agent(?:-card)?\.json$/i, kind: 'agent-card' },
  { re: /(^|\/)agent[-_]card\.json$/i, kind: 'agent-card' },

  { re: /(^|\/)\.claude-plugin\/(?:plugin|marketplace)\.json$/i, kind: 'plugin' },
  { re: /(^|\/)gemini-extension\.json$/i, kind: 'plugin' },
  { re: /(^|\/)(?:mcpb|dxt)\.json$/i, kind: 'extension' },

  { re: /(^|\/)(?:CLAUDE|AGENTS|AGENT|GEMINI|QWEN|KIRO|AMAZONQ|CONVENTIONS)(?:\.local|\.override)?\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.(?:cursor|aider|continue|kilocode|roo|trae|augment|windsurf|qoder|factory|opencode)rules$/i, kind: 'rules' },
  { re: /(^|\/)\.roorules(?:-[\w-]+)?$/i, kind: 'rules' },
  { re: /(^|\/)\.goosehints$/i, kind: 'rules' },
  { re: /(^|\/)\.augment-guidelines$/i, kind: 'rules' },
  { re: /(^|\/)global_rules\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.rules$/i, kind: 'rules' },
  { re: /(^|\/)\.github\/copilot-instructions\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.github\/instructions\/.+\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.copilot\/(?:copilot-instructions\.md|instructions\/.+\.md)$/i, kind: 'rules' },
  { re: /(^|\/)\.cursor\/rules\/.+\.(?:mdc|md)$/i, kind: 'rules' },
  { re: /(^|\/)\.claude\/rules\/.+\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.clinerules(?:\/[^/]+\.(?:md|txt))?$/i, kind: 'rules' },
  { re: /(^|\/)\.?cline\/rules\/.+\.(?:md|txt)$/i, kind: 'rules' },
  { re: /(^|\/)\.(?:kilocode|roo|trae|junie|windsurf|augment|kiro|devin|amp|zed|goose|opencode|crush)\/memories(?:\/.+)?\.(?:md|mdc|txt)$/i, kind: 'agent-memory' },
  { re: /(^|\/)\.qwen\/team-memory\/.+\.(?:md|txt)$/i, kind: 'agent-memory' },
  { re: /(^|\/)\.claude\/plans\/[^/]+\.md$/i, kind: 'agent-memory' },
  { re: /(^|\/)\.gemini\/tmp\/[^/]+\/plans\/[^/]+\.md$/i, kind: 'agent-memory' },
  { re: /(^|\/)\.cursor\/plans\/[^/]+\.md$/i, kind: 'agent-memory' },
  { re: /(^|\/)\.jules\/[^/]+\.md$/i, kind: 'agent-memory' },
  { re: /(^|\/)\.kiro\/specs\/[^/]+\/(?:requirements|design|tasks|bugfix)\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.(?:kilocode|roo|trae|junie|windsurf|augment|kiro|devin|amp|zed|goose|opencode|crush|qoder|factory)\/(?:rules?|guidelines?|steering)(?:\/.+)?\.(?:md|mdc|txt)$/i, kind: 'rules' },
  { re: /(^|\/)(?:\.agents?|\.gemini\/config)\/rules\/[^/]+\.(?:md|mdc|txt)$/i, kind: 'rules' },
  { re: /(^|\/)\.(?:roo|kilocode)\/rules-[\w-]+\/.+\.(?:md|mdc|txt)$/i, kind: 'rules' },
  { re: /(^|\/)\.continue\/rules\/.+\.(?:md|ya?ml)$/i, kind: 'rules' },
  { re: /(^|\/)\.amazonq\/rules\/.+\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.junie\/(?:playbook|guidelines)\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.trae\/(?:rules\/)?(?:project|user)_rules\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.(?:claude|factory)\/output-styles\/.+\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.openhands\/(?:microagents\/.+|skills\/[^/]+)\.md$/i, kind: 'rules' },
  { re: /\.instructions\.md$/i, kind: 'rules' },
  { re: /(^|\/)(?:SOUL|HEARTBEAT|HERMES|IFLOW|CODEBUDDY|BLACKBOX)\.md$/, kind: 'rules' },
  { re: /(^|\/)\.hermes\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.gemini\/(?:system|styleguide)\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.cursor\/bugbot\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.pi\/(?:agent\/)?(?:append_)?system\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.(?:zencoder|rulesync|vibe|pi|hermes|kilo|iflow|codebuddy|qodo|firebender|tabnine)\/(?:rules|guidelines)\/[^/]+\.(?:md|mdc)$/i, kind: 'rules' },
  { re: /(^|\/)(?:\.specify\/memory\/constitution|openspec\/project|\.beads\/prime|\.claude\/loop|\.greptile\/rules|\.grok\/grok|\.ralph\/(?:prompt|agents?))\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.gitlab\/duo\/(?:(?:chat|review|agent)-)?(?:rules|instructions)\.md$/i, kind: 'rules' },
  { re: /(^|\/)\.?agent-os\/(?:standards|instructions|specialists)\/[^/]+\.md$/i, kind: 'rules' },

  { re: /(^|\/)\.codex\/config\.(?:toml|json)$/i, kind: 'agent-config' },
  { re: /(^|\/)\.(?:gemini|qwen)\/settings\.json$/i, kind: 'agent-config' },
  { re: /(^|\/)\.gemini\/antigravity-cli\/settings\.json$/i, kind: 'agent-config' },
  { re: /(^|\/)\.qoder\/settings(?:\.local)?\.json$/i, kind: 'agent-config' },
  { re: /(^|\/)\.cursor\/(?:cli-config|cli|permissions|sandbox|settings)\.json$/i, kind: 'agent-config' },
  { re: /(^|\/)\.vscode\/settings\.json$/i, kind: 'agent-config' },
  { re: /(^|\/)\.kiro\/settings\/[^/]+\.json$/i, kind: 'agent-config' },
  { re: /(^|\/)\.(?:copilot|roo|kilocode|amazonq|zed|opencode|augment|junie|trae|factory)\/(?:settings|config)(?:\.local)?\.json$/i, kind: 'agent-config' },
  { re: /(^|\/)(?:(?:Application Support|Program Files)\/Factory|etc\/factory)\/settings\.json$/i, kind: 'agent-config' },
  { re: /(^|\/)\.github\/copilot\/settings(?:\.local)?\.json$/i, kind: 'agent-config' },
  { re: /(^|\/)opencode\.jsonc?$/i, kind: 'agent-config' },
  { re: /(^|\/)\.?crush\.json$/i, kind: 'agent-config' },
  { re: /(^|\/)\.?crushrc$/i, kind: 'agent-config' },
  { re: /(^|\/)\.kimi-code\/(?:config|local)\.toml$/i, kind: 'agent-config' },
  { re: /(^|\/)goose\/(?:config\/)?config\.ya?ml$/i, kind: 'agent-config' },
  { re: /(^|\/)(?:Code|Code - Insiders|VSCodium|Cursor|Windsurf|Trae|Qoder|Antigravity)\/User\/(?:profiles\/[^/]+\/)?settings\.json$/i, kind: 'agent-config' },
  { re: /(^|\/)(?:\.config\/zed|Zed)\/settings\.json$/i, kind: 'agent-config' },
  { re: /(^|\/)\.continue\/config\.(?:json|ya?ml)$/i, kind: 'agent-config' },
  { re: /(^|\/)\.continue\/(?:agents|assistants|configs|models|data|context|docs)\/[^/]+\.ya?ml$/i, kind: 'agent-config' },
  { re: /(^|\/)[^/]*\.continuerc\.json$/i, kind: 'agent-config' },
  { re: /(^|\/)\.aider\.(?:conf|model\.settings)\.ya?ml$/i, kind: 'agent-config' },
  { re: /(^|\/)\.codex\/(?:rules\/[^/]+\.rules|(?:agents\/[^/]+|[\w-]+\.config)\.toml)$/i, kind: 'agent-config' },
  { re: /(^|\/)kilo\.jsonc?$/i, kind: 'agent-config' },
  { re: /(^|\/)\.(?:pi(?:\/agent)?|iflow|amp|codebuddy)\/settings(?:\.local)?\.json$/i, kind: 'agent-config' },
  { re: /(^|\/)\.(?:gemini|qwen)\/policies\/[^/]+\.toml$/i, kind: 'agent-config' },
  { re: /(^|\/)\.(?:rovodev|hermes)\/config\.ya?ml$/i, kind: 'agent-config' },
  { re: /(^|\/)\.vibe\/(?:config|agents\/[^/]+)\.toml$/i, kind: 'agent-config' },
  { re: /(^|\/)\.?openclaw\.json$/i, kind: 'agent-config' },

  { re: /(^|\/)(?:\.devcontainer\/)?devcontainer\.json$/i, kind: 'dev-environment' },
  { re: /(^|\/)\.devcontainer\/[^/]+\/devcontainer\.json$/i, kind: 'dev-environment' },
  { re: /(^|\/)devcontainer-feature\.json$/i, kind: 'dev-environment' },
  { re: /(^|\/)\.devcontainer\/(?:[^/]+\/)?(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml$/i, kind: 'dev-environment' },
  { re: /(^|\/)\.vscode\/(?:tasks|extensions)\.json$/i, kind: 'dev-environment' },
  { re: /(^|\/)\.cursor\/environment\.json$/i, kind: 'dev-environment' },
  { re: /(^|\/)(?:\.gitpod\.ya?ml|gitpod\.yml)$/i, kind: 'dev-environment' },
  { re: /(^|\/)\.?devfile\.ya?ml$/i, kind: 'dev-environment' },
  { re: /(^|\/)\.replit$/i, kind: 'dev-environment' },
  { re: /(^|\/)\.idx\/dev\.nix$/i, kind: 'dev-environment' },
  { re: /(^|\/)\.openhands\/(?:setup|pre-commit)\.sh$/i, kind: 'exec-script' },
  { re: /(^|\/)\.cursor\/worktrees\.json$/i, kind: 'dev-environment' },
  { re: /(^|\/)\.codex\/environments\/[^/]+\.toml$/i, kind: 'dev-environment' },
  { re: /(^|\/)\.(?:zed\/tasks|claude\/launch|superset\/config|paradev\/config|container-use\/environment|emdash)\.json$/i, kind: 'dev-environment' },
  { re: /(^|\/)(?:conductor\.json|\.conductor\/settings\.toml)$/i, kind: 'dev-environment' },
  { re: /(^|\/)\.gitlab\/duo\/agent-config\.ya?ml$/i, kind: 'dev-environment' },
  { re: /(^|\/)(?:apm\.ya?ml|devbox\.json|\.?mise(?:\.local)?\.toml)$/i, kind: 'dev-environment' },
  { re: /(^|\/)\.claude\/scheduled_tasks\.json$/i, kind: 'prompt-template' },
  { re: /(^|\/)\.openclaw\/cron\/jobs\.json$/i, kind: 'prompt-template' },
  { re: /(^|\/)(?:\.coderabbit\.ya?ml|greptile\.json|\.greptile\/(?:config\.json|rules\.md)|\.pr_agent\.toml|\.sourcery\.ya?ml|(?:ellipsis|cubic)\.ya?ml)$/i, kind: 'prompt-template' },

  { re: /(^|\/)[\w.-]*modelfile$/i, kind: 'model-config' },
  { re: /(^|\/)(?:tokenizer_config|generation_config)\.json$/i, kind: 'model-config' },
];

export const CONTENT_ONLY_KINDS                                  = [
  'automation', 'guardrail', 'tool-manifest',
  'env-secret-file', 'other-artifact',
  'workflow',
];

export function stripWindowsAliases(path        )         {
  return String(path ?? '')
    .replace(/\\/g, '/')
    .replace(/^\/\/[?.]\/(?:unc\/)?/i, '')
    .split('/')
    .map((seg) => seg.replace(/::\$data$/i, '').replace(/(?<![. ])[. ]+$/, '') || seg)
    .join('/');
}

export function normalizeArtifactPath(path        )         {
  const raw = stripWindowsAliases(String(path ?? '').trim()).trim();
  if (!raw) return '';
  const lead = raw.startsWith('/') ? '/' : '';
  const drive = /^[a-zA-Z]:\//.test(raw) ? raw.slice(0, 3) : '';
  const out           = [];
  for (const seg of (drive ? raw.slice(3) : raw).split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (out.length && out[out.length - 1] !== '..') out.pop();
      else out.push('..');
      continue;
    }
    out.push(seg);
  }
  return (drive || lead) + out.join('/');
}

const SPEC_NOTE_RE = /(?:^|\/)\.kiro\/specs\//i;

export function artifactKindFor(path        )                              {
  const p = normalizeArtifactPath(path);
  if (!p) return null;
  for (const { re, kind } of ARTIFACT_PATHS) if (re.test(p)) return kind;
  return isInstructionPath(p) && !SPEC_NOTE_RE.test(p) ? 'rules' : null;
}

