export const INSTRUCTION_BASENAMES = new Set([
  'claude.md', 'agents.md', 'agent.md', 'gemini.md',
  '.cursorrules', '.windsurfrules', '.clinerules', '.aiderrules', '.continuerules',
  '.goosehints', 'copilot-instructions.md', 'conventions.md',
  'qwen.md', 'codex.md', 'cline.md', 'kilocode.md', 'roo.md', 'windsurf.md',
  '.kilocoderules', '.roorules', '.traerules', '.augmentrules', '.junie.md',
  'ruler.md', 'opencode.md', 'crush.md',

  'claude.local.md', 'agents.local.md', 'guidelines.md', '.rules', '.airules', '.agent.md', '.agents.md',
  'kiro.md', 'devin.md', 'zed.md', 'antigravity.md', 'amazonq.md', 'q.md',
  '.qoderrules', '.factoryrules', '.opencoderules', 'style.md',
  'agents.override.md', '.augment-guidelines', 'global_rules.md', 'qwen.local.md', 'gemini.local.md',
  'warp.md', 'replit.md',
]);

const INSTRUCTION_PATH_RES = [
  /(^|\/)\.claude\/rules\/.+\.md$/,
  /(^|\/)\.(roo|kilocode)\/rules-[\w-]+\/.+\.(md|mdc|txt)$/,
  /(^|\/)\.roorules(-[\w-]+)?$/,
  /(^|\/)\.continue\/rules\/.+\.(md|ya?ml)$/,
  /(^|\/)\.clinerules\/(?!(?:skills|hooks|workflows)\/).+\.(md|txt)$/,
  /(^|\/)\.?cline\/rules\/.+\.(md|txt)$/,
  /(^|\/)\.augment\/rules\/.+\.mdx$/,
  /(^|\/)\.qwen\/team-memory\/.+\.(md|txt)$/,
  /(^|\/)\.copilot\/instructions\/.+\.md$/,
  /(^|\/)\.github\/agents\/.+\.agent\.md$/,
  /(^|\/)\.junie\/playbook\.md$/,
  /(^|\/)\.trae\/(?:rules\/)?(?:project|user)_rules\.md$/,
  /(^|\/)\.openhands\/(?:microagents\/.+|skills\/[^/]+)\.md$/,
  /(^|\/)\.kiro\/specs\/.+\.md$/,
  /(^|\/)\.agents?\/rules\/.+\.(md|mdc|txt)$/,
  /(^|\/)\.gemini\/config\/rules\/.+\.md$/,
  /(^|\/)\.aiassistant\/rules\/.+\.md$/,
  /(^|\/)\.idx\/airules\.md$/,
  /(^|\/)\.tabnine\/guidelines\/.+\.md$/,
  /(^|\/)\.bolt\/prompt$/,
];

const WEB_ROOT_RE = /(?:^|\/)(?:public|static|www|wwwroot|htdocs|website)\//;
const SERVED_AGENT_DOC_RE = /(?:^|\/)(?:public|static|www|wwwroot|htdocs|website)\/agents\.md$/;
const FOLDER_ONLY_BASENAMES = new Set(['guidelines.md', 'style.md', 'q.md']);
const PRODUCT_NAMED_BASENAMES = new Set(['codex.md', 'cline.md', 'kilocode.md', 'roo.md', 'windsurf.md', 'ruler.md', 'opencode.md', 'crush.md', 'kiro.md', 'devin.md', 'zed.md', 'antigravity.md', 'amazonq.md', 'warp.md', 'replit.md', 'conventions.md']);
const DOCS_TREE_RE = /(?:^|\/)(?:docs?|documentation|wiki|guides?|website|site|blog|comparisons?|research(?:-[\w-]+)?|references?|examples?|integrations?|tutorials?)\//;
const IN_DOT_FOLDER_RE = /(?:^|\/)\.[^/]+\//;

export function isInstructionPath(p        )          {
  const lower = String(p ?? '').split(/[\\/]+/).join('/').toLowerCase();
  const base = lower.slice(lower.lastIndexOf('/') + 1);
  if (WEB_ROOT_RE.test(lower) && !SERVED_AGENT_DOC_RE.test(lower)) return false;
  return (
    (INSTRUCTION_BASENAMES.has(base) && (!FOLDER_ONLY_BASENAMES.has(base) || IN_DOT_FOLDER_RE.test(lower)) && !(PRODUCT_NAMED_BASENAMES.has(base) && DOCS_TREE_RE.test(lower) && !IN_DOT_FOLDER_RE.test(lower))) ||
    /(^|\/)\.github\/copilot-instructions\.md$/.test(lower) ||

    /(^|\/)\.github\/(instructions|prompts|chatmodes)\/.+\.(md|prompt\.md|chatmode\.md)$/.test(lower) ||

    /(^|\/)\.cursor\/rules\/.+\.(mdc|md)$/.test(lower) ||
    (/(^|\/)\.clinerules\/(?!(?:skills|hooks|workflows)\/)/.test(lower) && lower.endsWith('.md')) ||
    /(^|\/)\.(kilocode|roo|trae|junie|windsurf|augment)\/rules\/.+\.(md|mdc)$/.test(lower) ||
    /(^|\/)\.amazonq\/rules\/.+\.md$/.test(lower) ||
    /(^|\/)\.ruler\/.+\.md$/.test(lower) ||

    /(^|\/)\.(kilocode|roo|trae|junie|windsurf|augment|kiro|qoder|factory|opencode|crush|zed|goose|devin|antigravity|openclaw|clawhub|amp)\/(rules?|guidelines?|steering|memories)(\/.+)?\.(md|mdc|txt)$/.test(lower) ||
    /(^|\/)\.claude\/(output-styles|agents\/shared)\/.+\.md$/.test(lower) ||
    /(^|\/)\.(cursor|windsurf|codex|gemini|qwen)\/(memories|rules)\/.+\.(md|mdc)$/.test(lower) ||
    /(^|\/)\.ai-?rules\/.+\.(md|mdc|txt)$/.test(lower) ||
    /(^|\/)\.github\/agents\/.+\.md$/.test(lower) ||

    /(^|\/)\.claude\/claude\.md$/.test(lower) ||
    INSTRUCTION_PATH_RES.some((re) => re.test(lower))
  );
}

