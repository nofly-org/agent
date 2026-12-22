const ANY = Symbol('any');

const matches = (part, value) => part === ANY || part === value || (part instanceof RegExp && part.test(String(value)));

const fits = (shape, at) => shape.length === at.length && shape.every((part, i) => matches(part, at[i]));

const MODES = {
  'claude-code': [{ at: ['permissions', 'defaultMode'], asks: 'default' }],
  codex: [
    { at: ['approval_policy'], asks: 'on-request', file: /\.toml$/i },
    { at: ['profiles', ANY, 'approval_policy'], asks: 'on-request', file: /\.toml$/i },
  ],
  gemini: [{ at: ['general', 'defaultApprovalMode'], asks: 'default' }],
  'qwen-code': [{ at: ['tools', 'approvalMode'], asks: 'default' }],
  kimi: [{ at: ['default_permission_mode'], asks: 'manual' }],
  goose: [{ at: ['GOOSE_MODE'], asks: 'approve' }],
  crush: [{ at: ['options', 'default_mode'], asks: 'normal' }],
  copilot: [
    { at: ['defaultPermissionMode'], asks: 'manual' },
    { at: ['defaultMode'], asks: 'interactive' },
    { at: ['chat.permissions.default'], asks: 'default' },
  ],
};

const DECISIONS = {
  opencode: { asks: 'ask', fits: (at) => at.includes('permission') },
  gemini: { asks: 'ask_user', rules: true, fits: (at) => fits(['rule', ANY, 'decision'], at) },
  amp: { asks: 'ask', fits: (at) => fits(['amp.permissions', ANY, 'action'], at) },
  augment: { asks: 'ask-user', fits: (at) => fits(['toolPermissions', ANY, 'permission', 'type'], at) },
  zed: { asks: 'confirm', fits: (at) => fits(['agent', 'tool_permissions', 'default'], at) || fits(['agent', 'tool_permissions', 'tools', ANY, 'default'], at) },
  kimi: { asks: 'ask', rules: true, fits: (at) => fits(['permission', 'rules', ANY, 'decision'], at) },
  kiro: { asks: 'ask', rules: true, fits: (at) => fits(['rules', ANY, 'effect'], at) },
};

const ASK_LISTS = {
  'claude-code': { allow: ['permissions', 'allow'], ask: 'ask', deny: 'deny' },
  'qwen-code': { allow: ['permissions', 'allow'], ask: 'ask', deny: 'deny' },
  gemini: { allow: ['tools', 'allowed'], ask: 'confirmationRequired', deny: 'exclude', namesOnly: true },
  continue: { allow: ['allow'], ask: 'ask', deny: 'exclude' },
  zed: { allow: ['agent', 'tool_permissions', 'tools', ANY, 'always_allow'], ask: 'always_confirm', deny: 'always_deny' },
};

const SANDBOX_PATHS = [
  ['sandbox', 'filesystem', 'allowWrite', ANY],
  ['sandbox_workspace_write', 'writable_roots', ANY],
  ['permissions', ANY, 'filesystem', ANY],
  ['additionalReadwritePaths', ANY],
  [/^chat\.agent\.sandbox\b/, 'allowWrite', ANY],
];

const NEVER_ASKS = { kimi: ['auto'] };

export const isSandboxPath = (at) => SANDBOX_PATHS.some((shape) => fits(shape, at));

export const stillAsks = (vendor, { severity, value }) => severity === 'MEDIUM' && !NEVER_ASKS[vendor]?.includes(value);

export const askingMode = (vendor, at, file) =>
  MODES[vendor]?.find((mode) => fits(mode.at, at) && (!mode.file || mode.file.test(file)))?.asks ?? null;

export function askingDecision(vendor, at) {
  const recipe = DECISIONS[vendor];
  return recipe?.fits(at) ? recipe : null;
}

export function askListFor(vendor, at) {
  const recipe = ASK_LISTS[vendor];
  if (!recipe || typeof at[at.length - 1] !== 'number' || !fits(recipe.allow, at.slice(0, -1))) return null;
  const parent = at.slice(0, -2);
  return { ask: [...parent, recipe.ask], deny: [...parent, recipe.deny], namesOnly: recipe.namesOnly === true };
}

export function allowLists(vendor, doc) {
  const recipe = ASK_LISTS[vendor];
  if (!recipe) return [];
  const lists = [];
  const visit = (node, depth, at) => {
    if (depth === recipe.allow.length) {
      if (Array.isArray(node)) lists.push({ at, entries: node });
      return;
    }
    if (!node || typeof node !== 'object' || Array.isArray(node)) return;
    const part = recipe.allow[depth];
    for (const key of part === ANY ? Object.keys(node) : [part]) if (Object.hasOwn(node, key)) visit(node[key], depth + 1, [...at, key]);
  };
  visit(doc, 0, []);
  return lists;
}
