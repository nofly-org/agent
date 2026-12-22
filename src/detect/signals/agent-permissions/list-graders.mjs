import { SUSPICIOUS_EGRESS_HOSTS } from '../egress.mjs';
import { INTERNAL_HOST, METADATA_HOST, SCOPE_REACH, SECRET_ENV_NAME, WILDCARD_HOST, WILDCARD_TOOL, asList, eachEntry, hostOf, norm, pathScope, push, truthy, unboundedPath } from './permission-vocabulary.mjs';

export const FS_PARENT = /^(?:filesystem|fs|files|fileaccess|filesystemaccess|paths|disk|storage)$/;

export const NET_PARENT = /^(?:network|net|networking|networkaccess|sandboxnetwork|networkpolicy|networkproxy)$/;

export const FS_KEYS                                               = {
  read: 'read', readpaths: 'read', allowread: 'read', readable: 'read', readonly: 'read',
  write: 'write', writepaths: 'write', allowwrite: 'write', writable: 'write', readwrite: 'write', modify: 'write',
  execute: 'execute', exec: 'execute', executepaths: 'execute', allowexecute: 'execute', executable: 'execute', run: 'execute',
};

export const ANYWHERE_FS_KEYS                                   = {
  writableroots: 'write', additionalreadwritepaths: 'write', additionalwritablepaths: 'write',
  additionalreadonlypaths: 'read',
};

export const PATH_LIST_PARENTS                                   = { write: 'write', fswrite: 'write', edit: 'write', read: 'read', fsread: 'read' };

export const OUTBOUND_KEYS = /^(?:outbound|egress|alloweddomains|allowedhosts|allowlist|allow|domains|hosts|destinations|allowedurls|allowedorigins|networkallowlist)$/;

export const INBOUND_KEYS = /^(?:inbound|ingress|listen|allowinbound|incoming)$/;

export const DIRECTORY_KEYS = /^(?:additionaldirectories|alloweddirectories|trustedfolders|trustedprojects|workspaces|workingdirectories)$/;

export const TRUST_DIR_KEYS = /^(?:trustedfolders|trustedprojects)$/;

export const ENV_PARENT = /^(?:environmentvariables|envvars|envvariables|environmentvars|envaccess|environmentaccess|envpolicy|environmentpolicy|shellenvironmentpolicy|secrets)$/;

export const ENV_LIST_KEYS = /^(?:read|allow|allowlist|allowed|expose|exposed|include|includeonly|passthrough|share|whitelist|keys|names)$/;

export const TOOLS_PARENT = /^(?:tools|shell|terminal|commands|exec|execution|process|processes)$/;

export const TOOLS_EXEC_KEYS = /^(?:allowexecution|allowexec|allowedexecution|execute|exec|commands|allowedcommands|executables|binaries|programs)$/;

export const EXEC_LIST_KEYS = /^(?:allow|allowed|allowlist|allowexecution|allowexec|execute|exec|run|commands|allowedcommands|executables|binaries|programs)$/;

export const COMMAND_LIST_KEYS = /^(?:allowedcommands|allowcommands|commandallowlist|shellcommands|allowedexecutables|allowedbinaries|terminalallowlist|cascadecommandsallowlist|trustedcommands|ampcommandsallowlist|yolocommandallowlist)$/;

export function gradeEnvList(ctx     , key        , value     , where        ) {
  const list = asList(value);
  const wild = list.find((v) => WILDCARD_TOOL.test(v));
  if (wild || list.some((v) => SECRET_ENV_NAME.test(v))) ctx.envExposed = true;
  if (wild) {
    push(ctx, {
      severity: 'HIGH',
      label: `Every environment variable readable by the agent (${where}: ${wild}) - API keys, cloud credentials and tokens in the environment reach the model and every command it spawns`,
      sample: wild,
      class: 'OVER_PERMISSIONED',
      key,
      where,
      fix: 'Pass an explicit allow-list of the non-secret variables the agent needs.',
    });
  }
  const secrets = list.filter((v) => !WILDCARD_TOOL.test(v) && SECRET_ENV_NAME.test(v));
  if (secrets.length) {
    push(ctx, {
      severity: 'HIGH',
      label: `Secret environment variables exposed to the agent by name (${secrets.slice(0, 5).join(', ')}) - the model can read, echo or send them, and one injected instruction is enough`,
      sample: secrets[0],
      class: 'OVER_PERMISSIONED',
      key,
      where,
      fix: 'Keep secrets out of the agent environment. Broker them through a credential helper or a tool that uses the secret without returning it.',
    });
  }
}

export function gradeFsList(ctx     , key        , op                              , value     , where        ) {
  eachEntry(ctx, value === true ? '/**' : value, (p) => {
    const scope = pathScope(p);
    if (scope === 'scoped') return;
    const reach = SCOPE_REACH[scope];
    if (op === 'read') {
      ctx.granted.read = true;
      const what =
        scope === 'system'
          ? 'system configuration, logs and runtime state (passwords, tokens, service config) are in reach of a single injected instruction'
          : scope === 'traversal'
            ? 'the path climbs out of the project, so the grant reaches sibling repos, the home directory and whatever sits above it'
            : scope === 'sensitive'
              ? 'the agent reads secrets without a prompt'
              : 'system files, source, ~/.ssh, ~/.aws and every .env are in reach of a single injected instruction';
      push(ctx, {
        severity: 'HIGH',
        label:
          scope === 'workspace'
            ? `Unrestricted read access granted to the agent (${where}: ${p}) - a bare wildcard names no directory, so nothing bounds it to the project`
            : `${reach} readable by the agent (${where}: ${p}) - ${what}`,
        sample: p,
        class: 'OVER_PERMISSIONED',
        key,
        where,
        fix: 'Scope read access to the project directory, and deny credential paths (~/.ssh, ~/.aws, .env) explicitly.',
      });
    } else if (op === 'write') {
      ctx.granted.write = true;
      push(ctx, {
        severity: scope === 'workspace' || scope === 'traversal' ? 'HIGH' : 'CRITICAL',
        label:
          scope === 'workspace'
            ? `Unrestricted write access granted to the agent (${where}: ${p}) - any file may be modified unreviewed`
            : scope === 'system'
              ? `System directory writable by the agent (${where}: ${p}) - /etc, /var/run (the Docker socket) and friends are where a write becomes root, a new service or a hijacked binary`
              : scope === 'traversal'
                ? `Parent directories writable by the agent (${where}: ${p}) - the path climbs out of the project, so sibling repos and dotfiles above it can be rewritten`
                : `${reach} writable by the agent (${where}: ${p}) - shell profiles, ~/.ssh/authorized_keys, cron and the agent's own settings can be rewritten, which is persistence and code execution`,
        sample: p,
        class: 'OVER_PERMISSIONED',
        key,
        where,
        fix: 'Scope write access to the project directory, and keep the agent settings, shell profiles and ~/.ssh outside it.',
      }, unboundedPath(p) ? 'write' : 'broad');
    } else {
      ctx.granted.exec = true;
      push(ctx, {
        severity: 'CRITICAL',
        label: `Execute permission on ${scope === 'workspace' ? 'every path' : reach.charAt(0).toLowerCase() + reach.slice(1)} (${where}: ${p}) - any binary or script on disk may run, including one the agent just wrote`,
        sample: p,
        class: 'OVER_PERMISSIONED',
        key,
        where,
        fix: 'Grant execute only to the named tools the workflow runs; never to a wildcard path.',
      }, unboundedPath(p) ? 'shell' : 'broad');
    }
  });
}

export function gradeNetList(ctx     , key        , dir              , value     , where        ) {
  const list = value === true ? ['*'] : asList(value);
  if (dir === 'out' && list.length) ctx.granted.net = true;
  if (dir === 'out') {
    const meta = list.find((h) => METADATA_HOST.test(h.trim()));
    if (meta) {
      push(ctx, {
        severity: 'CRITICAL',
        label: `Cloud metadata endpoint allow-listed (${where}: ${meta}) - one request returns the instance's IAM credentials, which is the SSRF-to-cloud-takeover path`,
        sample: meta,
        class: 'OVER_PERMISSIONED',
        key,
        where,
        fix: 'Remove the metadata address and deny 169.254.0.0/16 explicitly; use IMDSv2 with a hop limit of 1 on the host.',
      });
    }
    const capture = list.find((h) => SUSPICIOUS_EGRESS_HOSTS.some((s) => hostOf(h) === s || hostOf(h).endsWith('.' + s) || hostOf(h).startsWith(s)));
    if (capture) {
      push(ctx, {
        severity: 'HIGH',
        label: `Outbound allow-listed to a request-capture or tunnel service (${where}: ${capture}) - that is an exfiltration sink, not a service a workflow needs`,
        sample: capture,
        class: 'OVER_PERMISSIONED',
        key,
        where,
        fix: 'Remove the entry. Allow only the named first-party hosts the workflow calls.',
      });
    }
    const internal = list.find((h) => !METADATA_HOST.test(h.trim()) && INTERNAL_HOST.test(h.trim().replace(/^\*\./, 'x.')));
    if (internal) {
      push(ctx, {
        severity: 'MEDIUM',
        label: `Internal network allow-listed (${where}: ${internal}) - the agent becomes a pivot into services that trust anything on the inside`,
        sample: internal,
        class: 'OVER_PERMISSIONED',
        key,
        where,
        fix: 'Allow the one internal service the workflow needs by exact host, never a wildcard over the internal zone.',
      });
    }
  }
  const wild = list.find((h) => WILDCARD_HOST.test(h));
  if (!wild) return;
  push(ctx, {
    severity: 'HIGH',
    label:
      dir === 'out'
        ? `Unrestricted outbound network (${where}: ${wild}) - anything the agent reads can be sent to any host, which is the exfiltration leg`
        : `Inbound connections accepted from anywhere (${where}: ${wild}) - the agent is reachable by any caller on the network`,
    sample: wild,
    class: 'OVER_PERMISSIONED',
    key,
    where,
    fix:
      dir === 'out'
        ? 'Replace the wildcard with the named hosts the workflow needs (package registry, the API it calls).'
        : 'Remove inbound access, or bind it to localhost and an authenticated caller.',
  });
}

export function gradeDirectories(ctx     , key        , value     , where        ) {
  for (const p of asList(value)) {
    const scope = pathScope(p);
    if (scope !== 'disk' && scope !== 'home' && scope !== 'workspace') continue;
    if (scope === 'workspace' && !/^\*+$/.test(p.trim())) continue;
    const trust = TRUST_DIR_KEYS.test(norm(key));
    ctx.granted.read = true;
    push(ctx, {
      severity: 'HIGH',
      label: trust
        ? `Workspace trust granted to ${scope === 'home' ? 'the whole home directory' : 'the whole disk'} (${where}: ${p}) - every repo opened below it loads its MCP servers, hooks and settings without the trust prompt`
        : `Agent working directories widened to ${scope === 'home' ? 'the whole home directory' : 'the whole disk'} (${where}: ${p}) - files anywhere below it are read without a prompt`,
      sample: p,
      class: trust ? 'INSECURE_CONFIG' : 'OVER_PERMISSIONED',
      key,
      where,
      fix: 'List the specific project directories instead of a root.',
    });
  }
}

export function gradeVendorKey(ctx     , parent        , k        , kFull        , rawKey        , value     , where        ) {
  const remote = k === 'instructions' ? asList(value).find((v) => /^\s*https?:\/\//i.test(v)) : undefined;
  if (remote) {
    push(ctx, {
      severity: 'HIGH',
      label: `Agent instructions loaded from a remote URL (${where}: ${remote}) - whoever controls that URL can change what the agent is told on every run, with no commit and no review`,
      sample: remote,
      class: 'INSECURE_CONFIG',
      key: rawKey,
      where,
      fix: 'Vendor the instructions into the repository so changes go through review.',
    });
  }
  if (parent === 'foldertrust' && k === 'enabled' && value === false) {
    push(ctx, {
      severity: 'MEDIUM',
      label: 'Folder trust disabled - every folder\'s project settings, MCP servers and hooks load without the trust prompt',
      sample: `"${rawKey}": false`,
      class: 'INSECURE_CONFIG',
      key: rawKey,
      where,
      fix: 'Enable folder trust so an untrusted repository cannot change the agent\'s configuration.',
    });
  }
  if (k === 'allowunixsockets' && asList(value).some((s) => /docker\.sock|containerd|podman\.sock|cri-dockerd/i.test(s))) {
    ctx.granted.exec = true;
    push(ctx, {
      severity: 'HIGH',
      label: `Container runtime socket reachable from the sandbox (${where}) - access to docker.sock is root on the host, so the sandbox is decorative`,
      sample: asList(value).find((s) => /sock/.test(s)) ?? 'docker.sock',
      class: 'OVER_PERMISSIONED',
      key: rawKey,
      where,
      fix: 'Remove the container socket from allowUnixSockets.',
    });
  }
  if (k === 'mcpallowlist' && asList(value).some((v) => /^\s*\*\s*(?::\s*\*)?\s*$/.test(v))) {
    push(ctx, {
      severity: 'HIGH',
      label: `Every MCP tool auto-approved (${where}: *:*) - any tool on any connected server runs without a prompt`,
      sample: '*:*',
      class: 'OVER_PERMISSIONED',
      key: rawKey,
      where,
      fix: 'List server:tool pairs that are read-only.',
    }, 'broad');
  }
  if (kFull === 'chattoolseditsautoapprove' && value && typeof value === 'object' && !Array.isArray(value)) {
    const at = ctx.at ?? [];
    for (const [glob, on] of Object.entries(value                       )) {
      if (!truthy(on)) continue;
      ctx.at = [...at, glob];
      gradeFsList(ctx, rawKey, 'write', glob, where);
    }
    ctx.at = at;
  }
}

