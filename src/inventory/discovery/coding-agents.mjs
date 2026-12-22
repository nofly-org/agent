import path from 'node:path';
import { agentKey } from '../../agents/agent-names.mjs';
import { fixCounts, planSettingsFix } from '../../agents/settings-fix/plan.mjs';
import { canonicalGrant, readVendorPosture } from '../agent-posture.mjs';
import { projectRoots } from '../project-roots.mjs';
import { readStateKeys } from '../vscode-state.mjs';
import { readEnvRedirects } from '../env-redirect.mjs';
import { installedCodingAgents } from './agent-table.mjs';
import { readText } from './fs-read.mjs';
import { agentVersionMeta } from './installed-versions.mjs';
import { agentAccount } from './agent-accounts.mjs';
import { PLAT, userDirs } from './platform.mjs';
import { execFileSync } from 'node:child_process';

export function listProcesses() {
  try {
    if (PLAT === 'win32') {
      const out = execFileSync(path.win32.join(process.env.SystemRoot || process.env.SYSTEMROOT || 'C:\\Windows', 'System32', 'tasklist.exe'), ['/fo', 'csv', '/nh'], { timeout: 4000, encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
      return out.split(/\r?\n/).map((l) => (l.match(/^"([^"]+)"/)?.[1] || '').toLowerCase()).filter(Boolean);
    }
    const out = execFileSync('/bin/ps', ['-eo', 'comm='], { timeout: 4000, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    return out.split(/\r?\n/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  } catch {
    return [];
  }
}

function localFix({ vendor, name }, { HOME, own, projects }) {
  try {
    const agent = agentKey(vendor);
    return { localFix: { agent, ...fixCounts(planSettingsFix({ agents: [{ vendor, name, key: agent }], home: HOME, own, projects: () => projects, readState: readStateKeys })) } };
  } catch {
    return {};
  }
}

export function discoverCodingAgents(roots = [process.cwd()], opts = {}) {
  const { HOME, own } = userDirs(opts.home);
  const cwd = own ? process.cwd() : null;
  const accountOf = (vendor) => {
    const account = agentAccount(vendor, HOME, { env: own ? process.env : {} });
    return account ? { account } : {};
  };
  const assets = [];
  let projects = null;
  for (const a of installedCodingAgents(opts)) {
    const guardFile = a.hookFiles.find((f) => {
      const t = readText(f, 20_000);
      return t != null && /nofly/i.test(t);
    });

    projects ??= projectRoots(cwd, roots, { home: opts.home });
    const posture = readVendorPosture(a.vendor, cwd, projects, { home: opts.home });
    const grant = canonicalGrant(posture);
    assets.push({
      type: 'AI_AGENT',
      name: a.name,
      identifier: `agent:${a.vendor}`,
      vendor: a.vendor,
      ...(grant ? { content: grant } : {}),
      metadata: {
        detectedAt: a.installedAt,
        ...agentVersionMeta(a.vendor, opts.home),
        ...accountOf(a.vendor),
        guarded: !!guardFile,
        guardFile: guardFile || null,
        ...localFix(a, { HOME, own, projects: cwd ? [cwd, ...projects] : projects }),
        envRedirects: readEnvRedirects(a.vendor, cwd, own ? process.env : {}, { home: opts.home }),
        posture: posture
          ? {
              tier: posture.tier,
              readable: posture.readable,
              claim: posture.claim,
              mode: posture.mode,
              allowCount: posture.allow.length,
              denyCount: posture.deny.length,
              askCount: posture.ask.length,
              allow: posture.allow.slice(0, 25),
              enableAllProjectMcpServers: posture.enableAllProjectMcpServers,
              switches: posture.switches,
              mcpServerCount: posture.mcpServers.length,
              autoApprovedMcp: posture.autoApprovedMcp,
              unreadableCount: posture.unreadableCount,
              projectsScanned: posture.projectsScanned,
              projectsWithSettings: posture.projectsWithSettings,

              sources: posture.sources.map((s) => ({ path: s.path, scope: s.scope, state: s.state, reason: s.reason })),
            }
          : null,
      },
    });
  }
  return assets;
}
