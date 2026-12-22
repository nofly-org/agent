import { clampAsset } from '../../core/wire-limits.mjs';
import { discoverAgentShortcuts, discoverHookAgents, discoverScheduledAgents } from './agent-launchers.mjs';
import { discoverAiApps } from './ai-apps.mjs';
import { discoverDockerMcpToolkit, discoverJupyterAi } from './ai-configs.mjs';
import { discoverAiClis } from './ai-clis.mjs';
import { discoverAiDependencies, discoverAiUsageInCode } from './ai-dependencies.mjs';
import { discoverAiServices } from './ai-services.mjs';
import { discoverAiWorkflows } from './ai-workflows.mjs';
import { discoverBrowserAssistants } from './browser-assistants.mjs';
import { discoverBrowserExtensions } from './browser-extensions.mjs';
import { discoverLocalModels } from './local-models.mjs';
import { discoverAiTools } from './ai-tools.mjs';
import { discoverCloudClis } from './cloud-clis.mjs';
import { discoverCodingAgents } from './coding-agents.mjs';
import { discoverIdeExtensions } from './ide-extensions.mjs';
import { discoverJetbrainsPlugins } from './jetbrains-plugins.mjs';
import { discoverMcpClients } from './mcp-clients.mjs';
import { MAX_CLIENTS_PER_SERVER, discoverMcpServers } from './mcp-servers.mjs';
import { discoverNotePlugins } from './note-plugins.mjs';
import { discoverDotenvKeys, discoverModelKeys } from './model-keys.mjs';
import { discoverRulesFiles } from './rules-files.mjs';
import { discoverVectorStores } from './vector-stores.mjs';
import { userDirs } from './platform.mjs';
import { resolveRoots, walkWorkspace } from './workspace.mjs';

const failures = [];

export function discoveryFailures() {
  return failures.slice();
}

function fromSource(source, read) {
  try {
    const found = read();
    return Array.isArray(found) ? found : [];
  } catch (error) {
    failures.push({ reason: 'source-failed', path: source, detail: String(error?.message ?? error).slice(0, 200) });
    return [];
  }
}

function addClients(server, same) {
  const clients = server.metadata?.clients;
  if (!Array.isArray(clients) || !Array.isArray(same.metadata?.clients)) return;
  const named = same.name === server.name ? {} : { name: same.name };
  clients.push(...same.metadata.clients.map((client) => ({ ...client, ...named })).slice(0, MAX_CLIENTS_PER_SERVER - clients.length));
}

export function discoverAll(roots = [process.cwd()], opts = {}) {
  const { autoExpand = true, home, extensions = true } = opts;
  const own = userDirs(home).own;
  const scanRoots = resolveRoots(roots, autoExpand, home);
  const files = walkWorkspace(scanRoots, { explicit: roots, home: userDirs(home).HOME });
  for (const cap of files.capped) failures.push(cap);
  const all = [
    ...fromSource('mcp-servers', () => discoverMcpServers(scanRoots, files, { home })),
    ...fromSource('rules-files', () => discoverRulesFiles(scanRoots, files)),
    ...fromSource('ai-dependencies', () => discoverAiDependencies(scanRoots, files)),
    ...fromSource('ai-usage-in-code', () => discoverAiUsageInCode(scanRoots, files)),
    ...fromSource('mcp-clients', () => discoverMcpClients(scanRoots, files)),
    ...fromSource('vector-stores', () => discoverVectorStores(scanRoots, files)),
    ...fromSource('dotenv-keys', () => discoverDotenvKeys(scanRoots, files)),
    ...fromSource('ai-tools', () => discoverAiTools({ home })),
    ...fromSource('coding-agents', () => discoverCodingAgents(scanRoots, { home })),
    ...(extensions ? fromSource('ide-extensions', () => discoverIdeExtensions({ home, onCap: (c) => failures.push(c) })) : []),
    ...(extensions ? fromSource('jetbrains-plugins', () => discoverJetbrainsPlugins({ home, onCap: (c) => failures.push(c) })) : []),
    ...(own ? fromSource('model-keys', () => discoverModelKeys()) : []),
    ...fromSource('cloud-clis', () => discoverCloudClis({ home })),
    ...fromSource('ai-apps', () => discoverAiApps({ home, own })),
    ...fromSource('ai-clis', () => discoverAiClis({ home })),
    ...(extensions ? fromSource('browser-extensions', () => discoverBrowserExtensions({ home, onCap: (c) => failures.push(c) })) : []),
    ...fromSource('browser-assistants', () => discoverBrowserAssistants({ home })),
    ...fromSource('local-models', () => discoverLocalModels({ home, files, onCap: (c) => failures.push(c) })),
    ...fromSource('ai-workflows', () => discoverAiWorkflows(files)),
    ...fromSource('ai-services', () => discoverAiServices(files)),
    ...fromSource('agent-shortcuts', () => discoverAgentShortcuts({ home })),
    ...fromSource('scheduled-agents', () => discoverScheduledAgents({ home })),
    ...fromSource('hook-agents', () => discoverHookAgents(scanRoots, { home })),
    ...fromSource('note-plugins', () => discoverNotePlugins({ home })),
    ...fromSource('jupyter-ai', () => discoverJupyterAi({ home })),
    ...fromSource('docker-mcp-toolkit', () => discoverDockerMcpToolkit({ home })),
  ];

  const clamped = all.map(clampAsset);

  const seen = new Map();
  for (const a of clamped) {
    const key = `${a.type}::${a.identifier || a.name}`;
    const first = seen.get(key);
    if (!first) seen.set(key, a);
    else if (a.type === 'MCP_SERVER') addClients(first, a);
  }
  return [...seen.values()];
}
