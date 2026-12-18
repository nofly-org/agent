import path from 'node:path';
import { parseYaml } from '../../core/yaml-lite.mjs';
import { parseJsonc } from '../../core/jsonc.mjs';
import { readText } from './fs-read.mjs';

export const WORKFLOW_FRAMEWORK_LABEL = {
  langgraph: 'LangGraph',
  crewai: 'CrewAI',
  autogen: 'AutoGen',
  promptflow: 'Prompt Flow',
  'google-adk': 'Google Agent Development Kit',
};

const MAX_LIST = 30;
const PLACEHOLDER_RE = /^(?:$|<|\$\{|\{\{|os\.environ|env:|your|xxx|sk-\.\.\.|placeholder|changeme|todo|none$|null$)/i;

const list = (v) => (Array.isArray(v) ? v : []);
const str = (v, max = 120) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const uniq = (xs) => [...new Set(xs.filter(Boolean))].slice(0, MAX_LIST);

export function hostOnly(url) {
  if (typeof url !== 'string' || !url.trim()) return undefined;
  try {
    const u = new URL(url.trim());
    if (!/^https?:$/.test(u.protocol)) return undefined;
    return `${u.protocol}//${u.host}`;
  } catch {
    return undefined;
  }
}

export function isInlineSecret(v) {
  return typeof v === 'string' && v.trim().length >= 8 && !PLACEHOLDER_RE.test(v.trim());
}

function parse(file, text) {
  if (/\.json$/i.test(file) || path.basename(file).startsWith('OAI_CONFIG_LIST')) {
    try {
      return parseJsonc(text);
    } catch {
      return null;
    }
  }
  try {
    return parseYaml(text);
  } catch {
    return null;
  }
}

function langgraph(doc) {
  if (!doc || typeof doc.graphs !== 'object' || Array.isArray(doc.graphs)) return null;
  const graphs = Object.entries(doc.graphs).slice(0, MAX_LIST).map(([name, ref]) => ({ name: name.slice(0, 80), entry: str(typeof ref === 'string' ? ref : ref?.path, 200) }));
  if (!graphs.length) return null;
  return {
    framework: 'langgraph',
    graphs,
    agentCount: graphs.length,
    dependencies: list(doc.dependencies).filter((d) => typeof d === 'string').slice(0, MAX_LIST),
    ...(doc.auth?.path ? { customAuth: true } : {}),
    ...(str(doc.python_version, 10) ? { pythonVersion: str(doc.python_version, 10) } : {}),
    ...(str(doc.node_version, 10) ? { nodeVersion: str(doc.node_version, 10) } : {}),
  };
}

function crewai(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return null;
  const agents = [];
  for (const [name, a] of Object.entries(doc)) {
    if (!a || typeof a !== 'object' || typeof a.role !== 'string' || typeof a.goal !== 'string') continue;
    agents.push({
      name: name.slice(0, 80),
      role: str(a.role, 160),
      ...(str(a.llm, 80) ? { model: str(a.llm, 80) } : {}),
      ...(list(a.tools).length ? { tools: list(a.tools).map((t) => str(String(t), 80)).filter(Boolean).slice(0, MAX_LIST) } : {}),
      ...(a.allow_delegation === true ? { delegation: true } : {}),
      ...(a.allow_code_execution === true ? { codeExecution: str(a.code_execution_mode, 20) ?? 'safe' } : {}),
    });
  }
  if (!agents.length) return null;
  return {
    framework: 'crewai',
    agents: agents.slice(0, MAX_LIST),
    agentCount: agents.length,
    models: uniq(agents.map((a) => a.model)),
    tools: uniq(agents.flatMap((a) => a.tools ?? [])),
    delegation: agents.some((a) => a.delegation),
    codeExecution: uniq(agents.map((a) => a.codeExecution)),
  };
}

function autogen(doc) {
  const entries = list(doc).filter((e) => e && typeof e === 'object' && typeof e.model === 'string');
  if (!entries.length) return null;
  return {
    framework: 'autogen',
    models: uniq(entries.map((e) => str(e.model, 80))),
    apiTypes: uniq(entries.map((e) => str(e.api_type, 40))),
    endpoints: uniq(entries.map((e) => hostOnly(e.base_url ?? e.api_base))),
    modelCount: entries.length,
    inlineKeys: entries.filter((e) => isInlineSecret(e.api_key)).length,
  };
}

function promptflow(doc, file) {
  if (!doc || typeof doc !== 'object') return null;
  if (path.basename(file).startsWith('flow.flex')) {
    const entry = str(doc.entry, 200);
    return entry ? { framework: 'promptflow', flowKind: 'flex', entry } : null;
  }
  const nodes = list(doc.nodes).filter((n) => n && typeof n === 'object');
  if (!nodes.length) return null;
  const llm = nodes.filter((n) => n.type === 'llm' || n.api === 'chat' || n.api === 'completion');
  return {
    framework: 'promptflow',
    flowKind: 'dag',
    nodeCount: nodes.length,
    llmNodes: llm.length,
    nodeTypes: uniq(nodes.map((n) => str(n.type, 40))),
    connections: uniq(nodes.map((n) => str(n.connection, 80))),
    models: uniq(llm.map((n) => str(n.inputs?.deployment_name ?? n.inputs?.model, 80))),
    inputs: Object.keys(doc.inputs ?? {}).slice(0, MAX_LIST),
  };
}

function adk(doc) {
  if (!doc || typeof doc !== 'object' || (typeof doc.name !== 'string' && typeof doc.agent_class !== 'string')) return null;
  if (typeof doc.instruction !== 'string' && typeof doc.model !== 'string' && !Array.isArray(doc.sub_agents)) return null;
  const tools = list(doc.tools).map((t) => str(typeof t === 'string' ? t : t?.name, 80));
  const subAgents = list(doc.sub_agents).map((s) => str(s?.config_path ?? s?.name ?? s?.code, 160));
  return {
    framework: 'google-adk',
    agentName: str(doc.name, 80),
    agentClass: str(doc.agent_class, 60),
    models: uniq([str(doc.model, 80)]),
    tools: uniq(tools),
    subAgents: uniq(subAgents),
    agentCount: 1 + subAgents.filter(Boolean).length,
  };
}

function readWorkflow(file, text) {
  const base = path.basename(file);
  const doc = parse(file, text);
  if (doc == null) return null;
  if (base === 'langgraph.json') return langgraph(doc);
  if (base.startsWith('OAI_CONFIG_LIST')) return autogen(doc);
  if (base.startsWith('flow.')) return promptflow(doc, file);
  if (base === 'root_agent.yaml') return adk(doc);
  if (/^(?:agents|crew)\.ya?ml$/.test(base)) return crewai(doc) ?? adk(doc);
  return null;
}

function displayName(file, facts) {
  const label = WORKFLOW_FRAMEWORK_LABEL[facts.framework];
  if (facts.agentName) return `${facts.agentName} (${label})`;
  const dir = path.basename(path.dirname(file));
  const project = dir === 'config' ? path.basename(path.dirname(path.dirname(file))) : dir;
  return `${project} (${label})`;
}

export function discoverAiWorkflows(files, opts = {}) {
  const read = opts.readText ?? readText;
  const assets = [];
  for (const { file } of files?.workflows ?? []) {
    const text = read(file, 400_000);
    if (text == null) continue;
    const facts = readWorkflow(file, text);
    if (!facts) continue;
    const clean = Object.fromEntries(Object.entries(facts).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)));
    assets.push({
      type: 'AGENT_WORKFLOW',
      name: displayName(file, facts),
      identifier: `workflow:${file}`,
      vendor: facts.framework,
      metadata: {
        ...clean,
        frameworkLabel: WORKFLOW_FRAMEWORK_LABEL[facts.framework],
        file,
        dir: path.dirname(file),
      },
    });
  }
  return assets;
}

export const __test = { readWorkflow };
