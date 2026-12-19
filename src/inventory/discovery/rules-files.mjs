import path from 'node:path';
import { readText } from './fs-read.mjs';
import { vendorFromPath } from './mcp-servers.mjs';
import { ruleKindOf, walkWorkspace } from './workspace.mjs';

export const RULE_KIND_LABEL = {
  'rules-file': 'Rules File',
  'agents-md': 'AGENTS.md Instructions',
  'claude-instructions': 'Claude Code Instructions',
  'gemini-instructions': 'Gemini Instructions',
  'qwen-instructions': 'Qwen Code Instructions',
  'crush-instructions': 'Crush Instructions',
  'augment-guidelines': 'Augment Guidelines',
  'aider-config': 'Aider Configuration',
  'cursor-rule': 'Cursor Rule',
  'copilot-instructions': 'Copilot Instructions',
  'copilot-prompt': 'Copilot Prompt File',
  'copilot-chatmode': 'Copilot Chat Mode',
  'copilot-agent': 'Copilot Custom Agent',
  'windsurf-rule': 'Windsurf Rule',
  'windsurf-workflow': 'Windsurf Workflow',
  'kiro-steering': 'Kiro Steering File',
  'cline-rule': 'Cline Rule',
  'roo-rule': 'Roo Code Rule',
  'continue-rule': 'Continue Rule',
  'amazonq-rule': 'Amazon Q Rule',
  'trae-rule': 'Trae Rule',
  'qoder-rule': 'Qoder Rule',
  'junie-guidelines': 'Junie Guidelines',
  'firebase-airules': 'Firebase Studio AI Rules',
  'gemini-styleguide': 'Gemini Code Assist Style Guide',
  prompty: 'Prompty Prompt',
  'github-models-prompt': 'GitHub Models Prompt',
};

const KIND_VENDOR = {
  'claude-instructions': 'claude-code',
  'gemini-instructions': 'gemini',
  'qwen-instructions': 'qwen-code',
  'crush-instructions': 'crush',
  'augment-guidelines': 'augment',
  'aider-config': 'aider',
  'copilot-instructions': 'copilot',
  'copilot-prompt': 'copilot',
  'copilot-chatmode': 'copilot',
  'copilot-agent': 'copilot',
  'cline-rule': 'cline',
  'continue-rule': 'continue',
  'junie-guidelines': 'junie',
  'firebase-airules': 'firebase-studio',
  prompty: 'prompty',
  'github-models-prompt': 'github-models',
};

const NAME_VENDOR = { 'CLAUDE.md': 'claude-code', 'GEMINI.md': 'gemini', 'QWEN.md': 'qwen-code', 'CRUSH.md': 'crush', 'AGENTS.md': 'agents-md', 'AGENT.md': 'amp', '.cursorrules': 'cursor', '.windsurfrules': 'windsurf', '.clinerules': 'cline', '.roorules': 'roo', '.augment-guidelines': 'augment', '.rules': 'zed', 'copilot-instructions.md': 'copilot' };

const FRONT_KEYS = ['description', 'applyTo', 'globs', 'alwaysApply', 'mode', 'model', 'tools', 'trigger', 'inclusion', 'name', 'agent'];

export function frontmatterFacts(text) {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(String(text ?? ''));
  if (!m) return {};
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (!kv || !FRONT_KEYS.includes(kv[1])) continue;
    let value = kv[2].trim().replace(/^["']|["']$/g, '');
    if (kv[1] === 'tools') {
      const list = value.replace(/^\[|\]$/g, '').split(',').map((t) => t.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
      out.tools = list.slice(0, 30);
      continue;
    }
    if (kv[1] === 'alwaysApply') {
      out.alwaysApply = /^true$/i.test(value);
      continue;
    }
    out[kv[1]] = value.slice(0, 200);
  }
  return out;
}

export function prompyModel(text) {
  const body = String(text ?? '');
  const api = /^\s*type:\s*["']?(azure_openai|openai|serverless|azure|anthropic)["']?/m.exec(body)?.[1] ?? null;
  const deployment = /^\s*(?:azure_deployment|model|name):\s*["']?([\w.:/-]{2,80})["']?\s*$/m.exec(body)?.[1] ?? null;
  return api || deployment ? { modelApi: api, modelName: deployment } : {};
}

export function discoverRulesFiles(roots = [process.cwd()], files = null) {
  const walk = files || walkWorkspace(roots);
  const assets = [];
  const seen = new Set();
  for (const { file, ruleKind } of walk.rules) {
    if (seen.has(file)) continue;
    seen.add(file);
    const content = readText(file, 50_000);
    if (content == null) continue;
    const base = path.basename(file);
    const kind = ruleKind ?? ruleKindOf(base, file) ?? 'rules-file';
    const fromPath = vendorFromPath(file);
    const vendor = fromPath !== 'project' ? fromPath : KIND_VENDOR[kind] ?? NAME_VENDOR[base] ?? 'rules';
    const facts = frontmatterFacts(content);
    assets.push({
      type: 'AI_RULES',
      name: base,
      identifier: file,
      vendor,
      metadata: {
        bytes: content.length,
        dir: path.dirname(file),
        ruleKind: kind,
        ruleKindLabel: RULE_KIND_LABEL[kind] ?? null,
        ...(kind === 'prompty' ? prompyModel(content) : {}),
        ...facts,
      },
      content: content.slice(0, 50_000),
    });
  }
  return assets;
}
