import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverAiApps } from '../src/inventory/discovery/ai-apps.mjs';
import { discoverAiClis } from '../src/inventory/discovery/ai-clis.mjs';
import { pyDeclares } from '../src/inventory/discovery/ai-dependencies.mjs';
import { classifyAiExtension, discoverBrowserExtensions, permissionFacts } from '../src/inventory/discovery/browser-extensions.mjs';
import { discoverLocalModels, ollamaModelName } from '../src/inventory/discovery/local-models.mjs';
import { discoverRulesFiles } from '../src/inventory/discovery/rules-files.mjs';
import { discoverAiWorkflows } from '../src/inventory/discovery/ai-workflows.mjs';
import { composeServices, discoverAiServices, dotenvEndpoints, litellmConfig, parsePort } from '../src/inventory/discovery/ai-services.mjs';
import { agentAccount } from '../src/inventory/discovery/agent-accounts.mjs';
import { walkWorkspace } from '../src/inventory/discovery/workspace.mjs';
import { parseYaml } from '../src/core/yaml-lite.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-ai-assets-'));
const put = (root, rel, body) => {
  const file = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
  return file;
};
const FAKE_KEY = 'sk-proj-Zq8LmW3xR7tYv2Np5Kd9Hs4Bc6Fg1Jr0Tu';

test('AI desktop apps are found by bundle and carry their version', () => {
  const home = tmp();
  const bundle = path.join(home, 'Applications', 'ChatGPT.app');
  put(bundle, 'Contents/Info.plist', '<plist><dict><key>CFBundleShortVersionString</key><string>1.2025.10</string></dict></plist>');
  const found = discoverAiApps({ home, own: false, platform: 'darwin' });
  const chat = found.find((a) => a.vendor === 'openai');
  assert.ok(chat, 'ChatGPT Desktop is found');
  assert.equal(chat.type, 'AI_TOOL');
  assert.equal(chat.metadata.category, 'chat-app');
  assert.equal(chat.metadata.categoryLabel, 'AI Chat App');
  assert.equal(chat.metadata.version, '1.2025.10');
  assert.equal(chat.metadata.installedApp, true);
});

test('no AI app is reported for an empty home', () => {
  assert.deepEqual(discoverAiApps({ home: tmp(), own: false, platform: 'darwin' }), []);
  assert.deepEqual(discoverAiApps({ home: tmp(), own: false, platform: 'linux' }), []);
});

test('AI command-line tools are found from pipx, npm and cargo', () => {
  const home = tmp();
  put(home, '.local/pipx/venvs/llm/pipx_metadata.json', JSON.stringify({ main_package: { package_version: '0.19.1' } }));
  put(home, 'npm/lib/node_modules/repomix/package.json', JSON.stringify({ name: 'repomix', version: '0.3.2' }));
  put(home, '.cargo/.crates2.json', JSON.stringify({ installs: { 'aichat 0.29.0 (registry+https://github.com/rust-lang/crates.io-index)': {} } }));
  const roots = { npm: [path.join(home, 'npm', 'lib', 'node_modules')], pipx: [path.join(home, '.local', 'pipx', 'venvs')], uv: [], brew: [], cask: [], cargo: [path.join(home, '.cargo', '.crates2.json')], go: [], gh: [] };
  const found = discoverAiClis({ roots });
  const byVendor = Object.fromEntries(found.map((a) => [a.vendor, a]));
  assert.equal(byVendor.llm.metadata.version, '0.19.1');
  assert.deepEqual(byVendor.llm.metadata.installSources, ['pipx']);
  assert.equal(byVendor.repomix.metadata.version, '0.3.2');
  assert.equal(byVendor.repomix.metadata.role, 'context-packer');
  assert.equal(byVendor.aichat.metadata.version, '0.29.0');
  assert.equal(byVendor.llm.identifier, 'ai-cli:llm');
  assert.equal(byVendor.llm.metadata.category, 'ai-cli');
});

test('a machine with no AI command-line tools reports none', () => {
  const home = tmp();
  put(home, 'npm/lib/node_modules/left-pad/package.json', JSON.stringify({ name: 'left-pad', version: '1.3.0' }));
  const roots = { npm: [path.join(home, 'npm', 'lib', 'node_modules')], pipx: [], uv: [], brew: [], cask: [], cargo: [], go: [], gh: [] };
  assert.deepEqual(discoverAiClis({ roots }), []);
});

test('browser extensions are classified as AI by name or description, never by an ambiguous word alone', () => {
  assert.equal(classifyAiExtension('Monica - Your ChatGPT AI Assistant', '').vendor !== undefined, true);
  assert.ok(classifyAiExtension('Claude', 'Chat with Claude from any tab'));
  assert.ok(classifyAiExtension('Page Helper', 'Summarize any page with GPT-4o'));
  assert.equal(classifyAiExtension('Dark Reader', 'Dark mode for every website'), null);
  assert.equal(classifyAiExtension('Merlin Theme', 'A wizard-coloured theme'), null);
  assert.equal(classifyAiExtension('Fathom Analytics', 'Simple website analytics'), null);
  assert.equal(classifyAiExtension('Mail Assistant', 'Sort your inbox with rules'), null);
});

test('extension permissions report broad host access and sensitive permissions', () => {
  const broad = permissionFacts(['tabs', 'cookies', 'storage'], ['<all_urls>']);
  assert.equal(broad.hostAccess, 'all-sites');
  assert.ok(broad.sensitivePermissions.includes('cookies'));
  const narrow = permissionFacts(['storage'], ['https://chat.openai.com/*']);
  assert.equal(narrow.hostAccess, 'some-sites');
  assert.deepEqual(narrow.sensitivePermissions, []);
});

test('a Chromium AI extension is read with its permissions, and an ordinary one is not reported', () => {
  const root = tmp();
  const ai = 'a'.repeat(32);
  const plain = 'b'.repeat(32);
  put(root, `Default/Extensions/${ai}/3.1.0_0/manifest.json`, JSON.stringify({
    name: '__MSG_appName__', default_locale: 'en', description: 'AI writing assistant powered by GPT-4',
    version: '3.1.0', manifest_version: 3, permissions: ['scripting', 'cookies', 'storage'], host_permissions: ['<all_urls>'],
    update_url: 'https://clients2.google.com/service/update2/crx',
  }));
  put(root, `Default/Extensions/${ai}/3.1.0_0/_locales/en/messages.json`, JSON.stringify({ appName: { message: 'Write Faster AI' } }));
  put(root, `Default/Extensions/${plain}/1.0.0_0/manifest.json`, JSON.stringify({ name: 'Tab Groups', description: 'Organise tabs', version: '1.0.0', manifest_version: 3 }));
  put(root, 'Default/Preferences', JSON.stringify({ extensions: { settings: { [ai]: { state: 1, location: 4 } } } }));
  const found = discoverBrowserExtensions({ roots: [{ engine: 'chromium', browser: 'chrome', label: 'Google Chrome', dir: root }] });
  assert.equal(found.length, 1);
  const ext = found[0];
  assert.equal(ext.name, 'Write Faster AI');
  assert.equal(ext.identifier, `browser-extension:chrome:${ai}`);
  assert.equal(ext.metadata.hostAccess, 'all-sites');
  assert.ok(ext.metadata.sensitivePermissions.includes('cookies'));
  assert.equal(ext.metadata.store, 'chrome-web-store');
  assert.equal(ext.metadata.installSource, 'unpacked');
  assert.equal(ext.metadata.enabled, true);
});

test('Ollama models are read from their manifests', () => {
  assert.equal(ollamaModelName(path.join('registry.ollama.ai', 'library', 'llama3.2', 'latest')), 'llama3.2:latest');
  const home = tmp();
  const models = path.join(home, '.ollama', 'models');
  const digest = 'sha256:' + 'c'.repeat(64);
  put(models, 'manifests/registry.ollama.ai/library/llama3.2/3b', JSON.stringify({
    config: { digest },
    layers: [{ mediaType: 'application/vnd.ollama.image.model', size: 2019393189, digest: 'sha256:' + 'd'.repeat(64) }],
  }));
  put(models, `blobs/${digest.replace(':', '-')}`, JSON.stringify({ model_format: 'gguf', model_family: 'llama', model_type: '3.2B', file_type: 'Q4_K_M' }));
  const found = discoverLocalModels({ home, stores: { ollama: models, hub: path.join(home, 'none'), files: [] } });
  assert.equal(found.length, 1);
  const m = found[0];
  assert.equal(m.type, 'AI_MODEL');
  assert.equal(m.name, 'llama3.2:3b');
  assert.equal(m.metadata.format, 'gguf');
  assert.equal(m.metadata.quantization, 'Q4_K_M');
  assert.equal(m.metadata.sizeBytes, 2019393189);
});

test('a Hugging Face cache flags pickle-only weights and clears safetensors ones', () => {
  const home = tmp();
  const hub = path.join(home, 'hub');
  put(hub, 'models--acme--pickled/snapshots/abc123/pytorch_model.bin', 'x');
  put(hub, 'models--acme--pickled/refs/main', 'abc123');
  put(hub, 'models--acme--safe/snapshots/def456/model.safetensors', 'x');
  put(hub, 'models--acme--safe/snapshots/def456/pytorch_model.bin', 'x');
  put(hub, 'models--acme--safe/refs/main', 'def456');
  const found = discoverLocalModels({ home, stores: { ollama: path.join(home, 'none'), hub, files: [] } });
  const byRepo = Object.fromEntries(found.map((m) => [m.metadata.repo, m]));
  assert.equal(byRepo['acme/pickled'].metadata.loadRunsCode, true);
  assert.equal(byRepo['acme/safe'].metadata.loadRunsCode, false);
  assert.equal(byRepo['acme/pickled'].metadata.revision, 'abc123');
});

test('an empty model store reports no models', () => {
  const home = tmp();
  assert.deepEqual(discoverLocalModels({ home, stores: { ollama: path.join(home, 'x'), hub: path.join(home, 'y'), files: [] } }), []);
});

test('rules files carry their kind and front-matter facts', () => {
  const root = tmp();
  put(root, '.cursor/rules/api.mdc', '---\ndescription: API conventions\nglobs: src/api/**\nalwaysApply: false\n---\nUse zod for validation.\n');
  put(root, '.github/copilot-instructions.md', 'Prefer small functions.\n');
  put(root, 'notes/random.md', 'Just notes.\n');
  const files = walkWorkspace([root], { explicit: [root] });
  const found = discoverRulesFiles([root], files);
  const cursor = found.find((a) => a.metadata.ruleKind === 'cursor-rule');
  assert.ok(cursor, 'cursor rule found');
  assert.equal(cursor.metadata.description, 'API conventions');
  assert.equal(cursor.metadata.alwaysApply, false);
  assert.ok(found.some((a) => a.metadata.ruleKind === 'copilot-instructions'));
  assert.ok(!found.some((a) => a.identifier?.includes('random.md') || a.metadata.file?.includes('random.md')));
});

test('agent workflows are read from LangGraph, CrewAI and AutoGen files, never sending a key', () => {
  const root = tmp();
  const lg = put(root, 'app/langgraph.json', JSON.stringify({ graphs: { agent: './agent.py:graph' }, dependencies: ['.'] }));
  const crew = put(root, 'crew/config/agents.yaml', 'researcher:\n  role: Senior Researcher\n  goal: Find facts\n  backstory: Curious\n  llm: gpt-4o\n  allow_delegation: true\n  tools:\n    - SerperDevTool\n');
  const oai = put(root, 'bot/OAI_CONFIG_LIST', JSON.stringify([{ model: 'gpt-4o', api_key: FAKE_KEY }, { model: 'llama3', base_url: 'http://user:pw@10.0.0.5:11434/v1?token=abc', api_key: 'os.environ/KEY' }]));
  const notCrew = put(root, 'k8s/agents.yaml', 'replicas: 3\nimage: nginx\n');
  const found = discoverAiWorkflows({ workflows: [lg, crew, oai, notCrew].map((file) => ({ file })) });
  const by = Object.fromEntries(found.map((a) => [a.vendor, a]));
  assert.equal(found.length, 3);
  assert.equal(by.langgraph.type, 'AGENT_WORKFLOW');
  assert.equal(by.langgraph.metadata.graphs[0].name, 'agent');
  assert.equal(by.crewai.metadata.delegation, true);
  assert.deepEqual(by.crewai.metadata.tools, ['SerperDevTool']);
  assert.equal(by.crewai.name, 'crew (CrewAI)');
  assert.equal(by.autogen.metadata.inlineKeys, 1);
  assert.deepEqual(by.autogen.metadata.endpoints, ['http://10.0.0.5:11434']);
  const wire = JSON.stringify(found);
  assert.ok(!wire.includes(FAKE_KEY), 'the key never leaves the machine');
  assert.ok(!wire.includes('pw@') && !wire.includes('token=abc'));
});

test('compose AI services report published ports, auth switched off and floating tags', () => {
  const doc = parseYaml([
    'services:',
    '  llm:',
    '    image: ollama/ollama:latest',
    '    ports:',
    '      - "11434:11434"',
    '  ui:',
    '    image: ghcr.io/open-webui/open-webui:v0.6.5',
    '    ports:',
    '      - "127.0.0.1:3000:8080"',
    '    environment:',
    '      WEBUI_AUTH: "False"',
    '      OPENAI_API_KEY: secret-value-here',
    '  web:',
    '    image: nginx:1.27',
    '    ports:',
    '      - "80:80"',
  ].join('\n'));
  const found = composeServices(doc, '/repo/compose.yaml');
  assert.equal(found.length, 2, 'nginx is not an AI service');
  const llm = found.find((s) => s.vendor === 'ollama');
  const ui = found.find((s) => s.vendor === 'open-webui');
  assert.equal(llm.type, 'AI_SERVICE');
  assert.equal(llm.metadata.publishedOnAllInterfaces, true);
  assert.equal(llm.metadata.imagePinned, 'floating');
  assert.equal(ui.metadata.publishedOnAllInterfaces, false);
  assert.equal(ui.metadata.publishedLoopbackOnly, true);
  assert.deepEqual(ui.metadata.authDisabled, ['WEBUI_AUTH']);
  assert.ok(ui.metadata.envKeys.includes('OPENAI_API_KEY'));
  assert.ok(!JSON.stringify(found).includes('secret-value-here'), 'environment values never leave the machine');
});

test('a self-hosted Plandex server is an AI service by its official image, and a look-alike is not', () => {
  const doc = parseYaml([
    'services:',
    '  plandex:',
    '    image: plandexai/plandex-server:server-v2.2.1',
    '  pinned:',
    '    image: docker.io/plandexai/plandex-server@sha256:' + 'a'.repeat(64),
    '  lookalike:',
    '    image: notplandexai/plandex-server:1.0',
    '  fork:',
    '    image: plandexai/plandex-server-fork:latest',
  ].join('\n'));
  const found = composeServices(doc, '/repo/compose.yaml');
  assert.deepEqual(found.map((s) => s.metadata.service), ['plandex', 'pinned']);
  assert.ok(found.every((s) => s.vendor === 'plandex' && s.metadata.category === 'agent-platform'));
  assert.equal(found[0].name, 'Plandex Server (plandex)');
  assert.equal(found[0].metadata.imagePinned, 'tag');
  assert.equal(found[1].metadata.imagePinned, 'digest');
});

test('compose port forms are read the way Docker reads them', () => {
  assert.deepEqual(parsePort('8080:80'), { container: 80, published: 8080, hostIp: null });
  assert.deepEqual(parsePort('127.0.0.1:8080:80/tcp'), { container: 80, published: 8080, hostIp: '127.0.0.1' });
  assert.deepEqual(parsePort('80'), { container: 80, published: null, hostIp: null });
  assert.deepEqual(parsePort({ target: 80, published: '8080', host_ip: '0.0.0.0' }), { container: 80, published: 8080, hostIp: '0.0.0.0' });
});

test('a LiteLLM config reports models and inline keys, and a plain config.yaml is ignored', () => {
  const lite = parseYaml([
    'model_list:',
    '  - model_name: gpt-4o',
    '    litellm_params:',
    '      model: azure/gpt-4o',
    '      api_base: https://acme.openai.azure.com/openai',
    `      api_key: ${FAKE_KEY}`,
    '  - model_name: claude',
    '    litellm_params:',
    '      model: anthropic/claude-sonnet',
    '      api_key: os.environ/ANTHROPIC_API_KEY',
    'general_settings:',
    `  master_key: sk-1234567890abcdefghij`,
  ].join('\n'));
  const [gw] = litellmConfig(lite, '/repo/proxy/config.yaml');
  assert.equal(gw.metadata.inlineKeys, 1);
  assert.equal(gw.metadata.masterKey, 'inline');
  assert.deepEqual(gw.metadata.providers, ['azure', 'anthropic']);
  assert.deepEqual(gw.metadata.endpoints, ['https://acme.openai.azure.com']);
  assert.ok(!JSON.stringify(gw).includes(FAKE_KEY));
  assert.deepEqual(litellmConfig(parseYaml('server:\n  port: 8080\n'), '/repo/config.yaml'), []);
});

test('endpoint settings in dotenv files keep the host and drop credentials', () => {
  const root = tmp();
  const env = put(root, '.env', [
    'OPENAI_BASE_URL=https://user:pw@llm-proxy.acme.internal/v1?api-key=zzz',
    'LANGFUSE_HOST=http://langfuse.acme.io',
    'OLLAMA_HOST=127.0.0.1:11434',
    'OPENAI_API_KEY=placeholder',
    'DATABASE_URL=postgres://x',
  ].join('\n'));
  const found = dotenvEndpoints([{ file: env }]);
  const by = Object.fromEntries(found.map((a) => [a.vendor, a]));
  assert.equal(found.length, 3);
  assert.equal(by.openai.metadata.endpoint, 'https://llm-proxy.acme.internal');
  assert.equal(by.langfuse.metadata.plainHttp, true);
  assert.equal(by.ollama.metadata.local, true);
  assert.equal(by.ollama.metadata.plainHttp, false);
  assert.ok(!JSON.stringify(found).includes('pw@') && !JSON.stringify(found).includes('zzz'));
});

test('discoverAiServices reads compose and gateway files the workspace walk collected', () => {
  const root = tmp();
  put(root, 'docker-compose.yml', 'services:\n  vec:\n    image: qdrant/qdrant:v1.12.0\n');
  put(root, 'litellm_config.yaml', 'model_list:\n  - model_name: m\n    litellm_params:\n      model: openai/gpt-4o-mini\n');
  const files = walkWorkspace([root], { explicit: [root] });
  const found = discoverAiServices(files);
  assert.ok(found.some((a) => a.vendor === 'qdrant' && a.metadata.category === 'vector-db'));
  assert.ok(found.some((a) => a.vendor === 'litellm' && a.metadata.category === 'ai-gateway'));
});

test('signed-in coding-agent accounts are read without any token', () => {
  const home = tmp();
  put(home, '.claude.json', JSON.stringify({ oauthAccount: { emailAddress: 'dev@acme.com', organizationName: 'Acme', organizationRole: 'admin', billingType: 'stripe_subscription' } }));
  const payload = Buffer.from(JSON.stringify({ email: 'dev@gmail.com', 'https://api.openai.com/auth': { chatgpt_plan_type: 'plus' } })).toString('base64url');
  const idToken = `eyJhbGciOiJub25lIn0.${payload}.sig`;
  put(home, '.codex/auth.json', JSON.stringify({ OPENAI_API_KEY: null, tokens: { id_token: idToken, access_token: 'access-secret-token', refresh_token: 'refresh-secret' } }));
  const claude = agentAccount('claude-code', home);
  assert.equal(claude.email, 'dev@acme.com');
  assert.equal(claude.emailDomain, 'acme.com');
  assert.equal(claude.organization, 'Acme');
  assert.equal(claude.authMethod, 'subscription');
  const codex = agentAccount('codex', home);
  assert.equal(codex.email, 'dev@gmail.com');
  assert.equal(codex.plan, 'plus');
  assert.equal(codex.authMethod, 'chatgpt');
  const wire = JSON.stringify([claude, codex]);
  assert.ok(!wire.includes('secret') && !wire.includes(idToken));
  assert.equal(agentAccount('gemini', tmp()), null);
  assert.equal(agentAccount('cursor', home), null);
});

test('a generic Python package name counts only where it is declared as a dependency', () => {
  assert.equal(pyDeclares('[project]\ndescription = "An mcp server"\nkeywords = ["mcp"]\n', 'mcp'), false);
  assert.equal(pyDeclares('[project]\ndependencies = ["mcp[cli]>=1.2"]\n', 'mcp'), true);
  assert.equal(pyDeclares('accelerate>=0.30\n', 'accelerate'), true);
  assert.equal(pyDeclares('# we accelerate builds\n', 'accelerate'), false);
});
