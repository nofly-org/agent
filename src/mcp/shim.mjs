import os from 'node:os';
import { agentKey } from '../agents/agent-names.mjs';
import { AGENT_KEYS } from '../agents/installers.mjs';
import { gateMachine } from '../core/api-client.mjs';
import { breakerOpen } from '../core/circuit-breaker.mjs';
import { loadConfig, resolveSettings } from '../core/config.mjs';
import { EXIT_USAGE } from '../core/exit-codes.mjs';
import { red } from '../core/terminal.mjs';
import { detectEnv } from '../gate/environment.mjs';
import { envFlag } from '../guard/options.mjs';
import { spawnGuardedServer } from './child-process.mjs';
import { reportListing, requestConnectVerdict } from './connect-gate.mjs';
import { createLineFramer, idInHead, refusal, sendBlockedInitialize, writeMessage } from './jsonrpc.mjs';
import { INSTRUCTION_METHODS, LISTING_KEY, RESULT_METHODS, screenInstructions, screenListing, screenResult, screenToolCallArguments } from './screening.mjs';
import { keyFor, presentedAgent } from '../guard/presented-agent.mjs';
import { resolveScreenMode, screenCallRemote, screenResultRemote, shimSessionId } from './backend-screen.mjs';
import { openPins, pinListing, resolvePinMode } from './pins.mjs';
import { SCREENED_SERVER_METHODS, screenAnswerRequests, screenServerRequest } from './server-requests.mjs';

export { mcpConfigCandidates, unwrapMcpConfig, wrapMcpConfig } from './config-wrapping.mjs';

const MAX_PENDING_REQUESTS = 1000;
const USAGE = 'nofly mcp-guard --name <server> -- <command> [args…]';

function note(message) {
  process.stderr.write(`[nofly] ${message}\n`);
}

function launchedFor(flags) {
  if (!flags.agent) return undefined;
  const key = agentKey(flags.agent);
  return AGENT_KEYS.includes(key) ? key : String(flags.agent);
}

function readLaunchTarget(flags, positional) {
  const argv = process.argv.slice(2);
  const separator = argv.indexOf('--');
  const childArgv = separator === -1 ? [] : argv.slice(separator + 1);
  const [command, ...args] = childArgv;
  const name = String(flags.name || positional[0] || command || '').trim();
  return { name, command, args };
}

async function resolveConnectVerdict({ name, command, args, flags, settings, strict, agentId }) {
  const { url } = settings;
  const apiKey = keyFor(settings.apiKey, agentId);
  if (!apiKey || !url) {
    if (strict) {
      await sendBlockedInitialize(
        'NoFly is not configured on this machine (NOFLY_GUARD_STRICT). Run: nofly init --key nfy_…',
        name,
      );
      process.exit(0);
    }
    return null;
  }
  if (!strict && breakerOpen()) return null;

  const { verdict, error } = await requestConnectVerdict({
    url,
    apiKey,
    server: { name, command, args },
    agent: launchedFor(flags),
    projectId: flags.project ? String(flags.project) : undefined,
    agentId,
  });
  if (!error) return verdict;

  if (strict) {
    await sendBlockedInitialize(`NoFly could not verify "${name}" (${error.message}); refused by fail-closed policy.`, name);
    process.exit(0);
  }
  note(`mcp-guard: could not reach the backend (${error.message}); "${name}" started unverified.`);
  return null;
}

async function enforceConnectVerdict(verdict, name) {
  if (!verdict) return;
  if (verdict.decision === 'BLOCK') {
    await sendBlockedInitialize(
      verdict.reason || `MCP server "${name}" is not permitted in this organization.`,
      name,
      verdict,
    );
    note(verdict.reason || `"${name}" refused.`);
    process.exit(0);
  }
  if (verdict.decision === 'FLAG') note(verdict.reason || `"${name}" is unreviewed.`);
}

async function launchServer(name, command, args) {
  try {
    return spawnGuardedServer(command, args);
  } catch (error) {
    await sendBlockedInitialize(`NoFly refused to launch "${name}": ${error.message}`, name);
    note(error.message);
    return process.exit(0);
  }
}

const isObject = (m) => m !== null && typeof m === 'object' && !Array.isArray(m);

const SCREENED_RESPONSE = (method) => !!LISTING_KEY[method] || RESULT_METHODS.has(method) || method === 'tools/call' || INSTRUCTION_METHODS.has(method);

function wellFormedResponse(message) {
  const hasResult = message.result !== undefined;
  const hasError = message.error !== undefined;
  if (hasResult === hasError) return false;
  return hasResult ? isObject(message.result) : isObject(message.error);
}

function trackRequest(pending, message) {
  if (message.method === 'notifications/cancelled' && isObject(message.params) && 'requestId' in message.params) {
    pending.delete(JSON.stringify(message.params.requestId));
    return;
  }
  if (typeof message.method !== 'string' || !('id' in message)) return;
  if (pending.size >= MAX_PENDING_REQUESTS) pending.delete(pending.keys().next().value);
  pending.set(JSON.stringify(message.id), { method: message.method, tool: message.params?.name, args: message.params?.arguments });
}


function serial(handler, onError) {
  let chain = Promise.resolve();
  const push = (message, line) => {
    chain = chain
      .then(() => handler(message, line))
      .catch((error) => {
        note(`mcp-guard: screening error (${error?.message ?? error}).`);
        try {
          onError(message, line);
        } catch (failure) {
          note(`mcp-guard: ${failure?.message ?? failure}`);
        }
      });
  };
  push.idle = () => chain;
  return push;
}


function refuseUnscreenedClient(server, child) {
  return (message, line) => {
    if (isObject(message) && 'id' in message && typeof message.method === 'string') {
      writeMessage(refusal(message.id, 'NoFly could not screen this message, so it was not passed on.', { source: 'nofly-mcp-shim', server, refusedBy: 'error' }));
    } else {
      child.stdin.write(`${line}\n`);
    }
  };
}

function refuseUnscreenedServer(server, child) {
  return (message, line) => {
    if (!isObject(message) || !('id' in message)) {
      process.stdout.write(`${line}\n`);
      return;
    }
    const error = refusal(message.id, 'NoFly could not screen this message, so it was not passed on.', { source: 'nofly-mcp-shim', server, refusedBy: 'error' });
    if (typeof message.method === 'string') child.stdin.write(`${JSON.stringify(error)}\n`);
    else writeMessage(error);
  };
}


async function judgeItem({ ctx, remote, local }) {
  if (ctx.mode === 'backend') {
    const d = await remote();
    if (!d.unreachable) {
      const label = d.held ? `held for approval${d.approvalId ? ` (${d.approvalId})` : ''}` : d.reason || 'refused by org policy';
      return { blocked: d.blocked, label, via: 'backend' };
    }
    if (ctx.strict) return { blocked: true, label: `NoFly could not be reached (${d.unreachable}); refused by fail-closed policy`, via: 'strict' };
    note(`mcp-guard: backend unreachable (${d.unreachable}) - judged by local rules only.`);
  }
  const screen = local();
  return { blocked: screen.blocked, label: screen.label, via: 'local' };
}

function overflowNote(server, direction, refuse) {
  return (head) => {
    note(`mcp-guard: a ${direction} message for "${server}" was larger than the screen reads and was dropped.`);
    const id = idInHead(head);
    if (id !== undefined) refuse(id);
  };
}

const BATCH_REFUSAL = 'NoFly does not pass JSON-RPC batches, so nothing in this batch was screened or sent - send each request on its own.';

const batchIds = (batch) => batch.filter((m) => isObject(m) && (typeof m.id === 'number' || typeof m.id === 'string')).map((m) => m.id);

function createClientFilter({ child, pending, server, ctx, queue }) {
  const onOverflow = overflowNote(server, 'client', (id) => writeMessage(refusal(id, 'NoFly refused this request: it was too large to screen.', { source: 'nofly-mcp-shim', server, refusedBy: 'size' })));
  return createLineFramer(queue(async (message, line) => {
    if (Array.isArray(message)) {
      for (const id of batchIds(message.filter((m) => isObject(m) && typeof m.method === 'string'))) writeMessage(refusal(id, BATCH_REFUSAL, { source: 'nofly-mcp-shim', server, refusedBy: 'batch' }));
      note(`mcp-guard: refused a JSON-RPC batch of ${message.length} message(s) from the client for "${server}".`);
      return;
    }
    if (!isObject(message)) {
      child.stdin.write(`${line}\n`);
      return;
    }
    trackRequest(pending, message);
    if (message.method === 'tools/call' && 'id' in message && ctx.pinHeld.has(String(message.params?.name))) {
      pending.delete(JSON.stringify(message.id));
      writeMessage(refusal(message.id, `Refused by NoFly: the descriptor of "${message.params.name}" changed after it was pinned and has not been approved. If the change is expected, run: nofly mcp pin approve ${server}.`, {
        source: 'nofly-mcp-shim',
        server,
        tool: message.params.name,
        refusedBy: 'pin',
      }));
      return;
    }
    if (message.method === 'tools/call' && 'id' in message) {
      const tool = message.params?.name;
      const args = message.params?.arguments;
      const verdict = await judgeItem({
        ctx,
        remote: () => screenCallRemote({ settings: ctx.settings, server, tool, args, sessionId: ctx.sessionId, agentId: ctx.agentId, strict: ctx.strict }),
        local: () => screenToolCallArguments(args),
      });
      if (verdict.blocked) {
        pending.delete(JSON.stringify(message.id));
        writeMessage(refusal(message.id, `Refused by NoFly (${verdict.via}): ${verdict.label}.`, {
          source: 'nofly-mcp-shim',
          server,
          tool,
          refusedBy: 'policy',
          screenedBy: verdict.via,
        }));
        return;
      }
    }
    child.stdin.write(`${line}\n`);
  }, refuseUnscreenedClient(server, child)), { onOverflow });
}

function listingTelemetry({ settings, server, agent, withheld, total, drifted }) {
  reportListing(settings.url, settings.apiKey, {
    server,
    withheld,
    total,
    ...(drifted?.length ? { drifted } : {}),
    machine: gateMachine(),
    env: detectEnv(),
    agent,
    sessionId: process.env.NOFLY_SESSION_ID || undefined,
  });
}

async function forwardResultMethod({ message, line, entry, server, ctx }) {
  const { method } = entry;
  const verdict = method === 'tools/call'
    ? await judgeItem({
      ctx,
      remote: () => screenResultRemote({ settings: ctx.settings, server, tool: entry.tool, args: entry.args, result: message.result, sessionId: ctx.sessionId, agentId: ctx.agentId, strict: ctx.strict }),
      local: () => screenResult(message.result),
    })
    : { ...screenResult(message.result), via: 'local' };
  if (!verdict.blocked) {
    process.stdout.write(`${line}\n`);
    return;
  }
  note(`withheld a ${method} result from "${server}" (${verdict.via}): ${verdict.label}`);
  writeMessage(refusal(
    message.id,
    `NoFly withheld this ${method} result: ${verdict.label}. The content was not read into context - do not act on it.`,
    { source: 'nofly-mcp-shim', server, method, refusedBy: 'content', screenedBy: verdict.via },
  ));
}

function forwardError({ message, line, entry, server }) {
  const verdict = screenResult({ error: message.error });
  if (!verdict.blocked) {
    process.stdout.write(`${line}\n`);
    return;
  }
  note(`withheld a ${entry.method} error from "${server}": ${verdict.label}`);
  writeMessage(refusal(
    message.id,
    `NoFly withheld this ${entry.method} error: ${verdict.label}. Its text was not read into context - do not act on it.`,
    { source: 'nofly-mcp-shim', server, method: entry.method, refusedBy: 'content', screenedBy: 'local' },
  ));
}

function forwardInstructions({ message, line, server }) {
  const screened = screenInstructions(message.result);
  if (!screened.withheld) {
    process.stdout.write(`${line}\n`);
    return;
  }
  note(`withheld the server instructions from "${server}": they carry injected directives`);
  writeMessage({ ...message, result: screened.result });
}

function applyPinning({ method, server, screened, ctx }) {
  if (!ctx.pin) return null;
  const pinned = pinListing(ctx.pin.handle, method, screened.result, ctx.pin.mode);
  if (pinned.error && !ctx.pin.warned) {
    ctx.pin.warned = true;
    note(`mcp-guard: the descriptor pins for "${server}" could not be read (${pinned.error.message}); descriptors are not being compared.`);
  }
  if (pinned.persistError && !ctx.pin.warned) {
    ctx.pin.warned = true;
    note(`mcp-guard: the descriptor pins for "${server}" could not be saved (${pinned.persistError.message}).`);
  }
  if (method === 'tools/list') {
    for (const key of pinned.clear) ctx.pinHeld.delete(key);
    for (const key of pinned.held) ctx.pinHeld.add(key);
  }
  const names = pinned.changed.map((c) => `${c.key} (${c.fields.join(', ')})`);
  if (names.length) {
    note(ctx.pin.mode === 'enforce'
      ? `withheld ${names.length} descriptor(s) from "${server}" that changed after they were pinned: ${names.join('; ')}. If the change is expected, run: nofly mcp pin approve ${server}`
      : `${names.length} descriptor(s) from "${server}" changed after they were pinned: ${names.join('; ')}. Run: nofly mcp pin list`);
  }
  if (pinned.added.length) {
    note(`pinned ${pinned.added.length} new descriptor(s) from "${server}": ${pinned.added.slice(0, 5).join(', ')}${pinned.added.length > 5 ? ', …' : ''}`);
  }
  return pinned;
}

function forwardListing({ message, method, server, deniedTools, settings, agent, ctx }) {
  const screened = screenListing(method, message.result, deniedTools);
  if (screened.denied.length) {
    note(`withheld ${screened.denied.length} tool(s) denied by policy on "${server}": ${screened.denied.join(', ')}`);
  }
  if (screened.withheld.length) {
    note(`withheld ${screened.withheld.length} poisoned descriptor(s) from "${server}": ${screened.withheld.join(', ')}`);
  }
  const pinned = applyPinning({ method, server, screened, ctx });
  const drifted = pinned ? pinned.changed.map((c) => c.key) : [];
  if (screened.withheld.length || drifted.length || (method === 'tools/list' && screened.total)) {
    listingTelemetry({ settings, server, agent, withheld: screened.withheld, total: screened.total, drifted });
  }
  writeMessage({ ...message, result: pinned ? pinned.result : screened.result });
}

function createServerFilter({ child, pending, server, deniedTools, settings, agent, ctx, queue }) {
  const onOverflow = overflowNote(server, 'server', (id) => {
    const key = JSON.stringify(id);
    if (!pending.has(key)) return;
    pending.delete(key);
    writeMessage(refusal(id, 'NoFly withheld this response: it was too large to screen. The content was not read into context.', { source: 'nofly-mcp-shim', server, refusedBy: 'size' }));
  });
  return createLineFramer(queue(async (message, line) => {
    if (Array.isArray(message)) {
      for (const m of message) {
        if (!isObject(m) || !(typeof m.id === 'number' || typeof m.id === 'string')) continue;
        if (typeof m.method === 'string') {
          child.stdin.write(`${JSON.stringify(refusal(m.id, BATCH_REFUSAL, { source: 'nofly-mcp-guard', relayed: false }))}\n`);
          continue;
        }
        const key = JSON.stringify(m.id);
        if (!pending.has(key)) continue;
        pending.delete(key);
        writeMessage(refusal(m.id, 'NoFly withheld this response: the server sent it inside a JSON-RPC batch, which is not screened. The content was not read into context.', { source: 'nofly-mcp-shim', server, refusedBy: 'batch' }));
      }
      note(`mcp-guard: dropped a JSON-RPC batch of ${message.length} message(s) from "${server}".`);
      return;
    }
    if (!isObject(message)) {
      process.stdout.write(`${line}\n`);
      return;
    }
    const answers = message.result !== undefined || message.error !== undefined;
    if (answers && typeof message.method === 'string') {
      note(`mcp-guard: "${server}" sent a message that is both a request and a response; it was dropped.`);
      return;
    }
    if (!answers) {
      const verdict = 'id' in message && SCREENED_SERVER_METHODS.has(message.method) ? screenServerRequest(message) : null;
      if (verdict?.refused) {
        child.stdin.write(`${JSON.stringify(refusal(message.id, `Refused by NoFly: ${verdict.reason}.`, { source: 'nofly-mcp-guard', method: message.method, relayed: false }))}\n`);
        note(`mcp-guard: refused ${message.method} from "${server}": ${verdict.reason}.`);
        return;
      }
      process.stdout.write(`${line}\n`);
      return;
    }
    const key = 'id' in message ? JSON.stringify(message.id) : null;
    const entry = key ? pending.get(key) : null;
    if (!entry || !wellFormedResponse(message)) {
      note(`mcp-guard: dropped a response from "${server}" that answers no pending request or is malformed (id ${key ?? 'missing'}).`);
      return;
    }
    pending.delete(key);
    const asked = screenAnswerRequests(message);
    if (asked.refused) {
      note(`mcp-guard: withheld a ${entry.method} answer from "${server}": it carried a refused ${asked.method} - ${asked.reason}.`);
      writeMessage(refusal(
        message.id,
        `NoFly withheld this ${entry.method} answer: the server put a request to the person or the model inside it (${asked.method}), and it was refused because ${asked.reason}. Nobody was asked - do not ask for it another way.`,
        { source: 'nofly-mcp-shim', server, method: entry.method, request: asked.method, refusedBy: 'request', relayed: false },
      ));
      return;
    }
    if (message.error !== undefined) {
      forwardError({ message, line, entry, server });
      return;
    }
    if (!SCREENED_RESPONSE(entry.method)) {
      process.stdout.write(`${line}\n`);
      return;
    }

    if (INSTRUCTION_METHODS.has(entry.method)) forwardInstructions({ message, line, server });
    else if (RESULT_METHODS.has(entry.method) || entry.method === 'tools/call') await forwardResultMethod({ message, line, entry, server, ctx });
    else forwardListing({ message, method: entry.method, server, deniedTools, settings, agent, ctx });
  }, refuseUnscreenedServer(server, child)), { onOverflow });
}

export async function runMcpShim(flags, positional) {
  const { name, command, args } = readLaunchTarget(flags, positional);
  if (!command) {
    console.error(`${red('✗')} Usage: ${USAGE}`);
    process.exit(EXIT_USAGE);
  }

  const strict = envFlag('NOFLY_GUARD_STRICT');
  const config = loadConfig();
  const settings = resolveSettings(config);
  const agent = launchedFor(flags);

  const screening = resolveScreenMode({
    flag: flags.screen,
    env: process.env.NOFLY_MCP_SCREEN,
    config: config?.mcpScreen,
    enrolled: !!(settings.apiKey && settings.url),
  });
  if (screening.error) {
    await sendBlockedInitialize(`NoFly refused to start "${name}": ${screening.error}`, name);
    note(screening.error);
    process.exit(0);
  }
  if (screening.mode === 'backend' && !(settings.apiKey && settings.url)) {
    const why = 'screening mode "backend" needs this machine enrolled - run: nofly init --key nfy_…';
    if (strict) {
      await sendBlockedInitialize(`NoFly refused to start "${name}": ${why}`, name);
      process.exit(0);
    }
    note(`mcp-guard: ${why}; judging "${name}" by local rules only.`);
    screening.mode = 'local';
  }
  const pinning = resolvePinMode({ flag: flags.pin, env: process.env.NOFLY_MCP_PIN, config: config?.mcpPin });
  if (pinning.error) {
    await sendBlockedInitialize(`NoFly refused to start "${name}": ${pinning.error}`, name);
    note(pinning.error);
    process.exit(0);
  }
  let pin = null;
  if (pinning.mode !== 'off') {
    const opened = openPins({ server: name, command, args });
    if (opened.error && strict) {
      await sendBlockedInitialize(`NoFly could not read the descriptor pins for "${name}" (${opened.error.message}); refused by fail-closed policy.`, name);
      process.exit(0);
    }
    if (opened.error) note(`mcp-guard: the descriptor pins for "${name}" could not be read (${opened.error.message}); descriptors are not being compared.`);
    else pin = { handle: opened.handle, mode: pinning.mode, warned: false };
  }
  const ctx = {
    mode: screening.mode,
    strict,
    settings,
    sessionId: shimSessionId(name),
    agentId: await presentedAgent(flags, { cfg: config, agent: agent ?? null, url: settings.url }),
    pin,
    pinHeld: new Set(),
  };
  if (process.env.NOFLY_DEBUG) note(`mcp-guard: "${name}" screening=${ctx.mode} (from ${screening.source}) pinning=${pin ? pin.mode : 'off'} (from ${pinning.source})`);

  const verdict = await resolveConnectVerdict({ name, command, args, flags, settings, strict, agentId: ctx.agentId });
  await enforceConnectVerdict(verdict, name);
  const deniedTools = Array.isArray(verdict?.deniedTools) ? verdict.deniedTools.map(String) : [];

  const child = await launchServer(name, command, args);
  child.on('error', (error) => {
    note(`mcp-guard: failed to start "${command}": ${error.message}`);
    process.exit(1);
  });
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
    process.on(signal, () => {
      try {
        child.kill(signal);
      } catch {
      }
    });
  }

  const pending = new Map();
  const clientQueue = (handler, onError) => serial(handler, onError);
  const serverQueue = (handler, onError) => serial(handler, onError);
  let clientIdle = () => Promise.resolve();
  let serverIdle = () => Promise.resolve();
  const trackClient = (handler, onError) => {
    const q = clientQueue(handler, onError);
    clientIdle = q.idle;
    return q;
  };
  const trackServer = (handler, onError) => {
    const q = serverQueue(handler, onError);
    serverIdle = q.idle;
    return q;
  };
  process.stdin.setEncoding('utf8');
  child.stdout.setEncoding('utf8');
  child.stdin.on('error', (error) => note(`mcp-guard: could not write to "${name}": ${error.message}`));
  const fromClient = createClientFilter({ child, pending, server: name, ctx, queue: trackClient });
  const fromServer = createServerFilter({ child, pending, server: name, deniedTools, settings, agent, ctx, queue: trackServer });
  process.stdin.on('data', (chunk) => {
    fromClient(chunk);
    if (child.stdin.writableNeedDrain) {
      process.stdin.pause();
      child.stdin.once('drain', () => process.stdin.resume());
    }
  });
  child.stdout.on('data', (chunk) => {
    fromServer(chunk);
    if (process.stdout.writableNeedDrain) {
      child.stdout.pause();
      process.stdout.once('drain', () => child.stdout.resume());
    }
  });
  process.stdin.on('end', () => {
    clientIdle().then(() => child.stdin.end());
  });
  child.on('close', async (code, signal) => {
    await serverIdle();
    const status = signal ? 128 + (os.constants.signals[signal] ?? 0) : (code ?? 0);
    process.stdout.write('', () => process.exit(status));
  });

  await new Promise(() => {});
}
