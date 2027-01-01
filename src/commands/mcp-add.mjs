import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, resolveSettings } from '../core/config.mjs';
import { readJsonFile, writeJsonFile } from '../core/json-file.mjs';
import { parseJsonc } from '../core/jsonc.mjs';
import { put } from '../core/plain-map.mjs';
import { readFailure, readRegularText } from '../core/safe-read.mjs';
import { EXIT_USAGE } from '../core/exit-codes.mjs';
import { SEV_COLOR, bold, cyan, dim, green, red, yellow } from '../core/terminal.mjs';
import { localGate } from '../detect/guard-signals.mjs';
import { maskDeep } from '../detect/secret-mask.mjs';
import { maskServerSecrets, normalizeServerEntry } from '../detect/signals/mcp-config.mjs';
import { mcpIndexAlert, mcpLookup, mcpLookupId, parseEnvKV, splitCommandLine, worstMcpVerdict } from '../mcp/lookup.mjs';
import { printAlternatives } from '../models/lookup.mjs';
import { withMcpAdvisories } from '../gate/advisories.mjs';

const MAX_FINDINGS_SHOWN = 6;
const RUNNER_NAMES = /^(npx|bunx|pnpx|uvx|uv|node|deno|bun|python3?|py|docker|podman|sh|bash|zsh|ruby|go|cargo|dotnet)$/i;

function usageExit(message, hint) {
  console.error(`${red('✗')} ${message}`);
  if (hint) console.error(dim('  Try: ') + bold(hint));
  process.exit(EXIT_USAGE);
}

function buildServerEntry(flags, positional) {
  const server = {};
  if (flags.url) server.url = String(flags.url);

  const tokens = flags.command ? splitCommandLine(flags.command) : positional.slice(2);
  if (tokens.length) {
    [server.command] = tokens;
    if (tokens.length > 1) server.args = tokens.slice(1);
  }
  if (flags.env) server.env = parseEnvKV(flags.env);
  return { server, tokens };
}

function assertUsableArguments(name, server, tokens) {
  if (!server.command) return;
  if (String(server.command).startsWith('-')) {
    usageExit(
      `"${server.command}" is a flag, not a command - the server NAME comes first.`,
      `nofly mcp add <name> ${[server.command, ...(server.args || [])].join(' ')}`,
    );
  }
  const program = String(server.command).split(/[\\/]/).pop().replace(/\.(exe|cmd|bat)$/i, '');
  if (RUNNER_NAMES.test(String(name)) && !RUNNER_NAMES.test(program) && !/[\\/]/.test(String(server.command))) {
    usageExit(
      `"${name}" is a runner, not a server name - it looks like the NAME argument was left out.`,
      `nofly mcp add <name> ${[name, ...tokens].join(' ')}`,
    );
  }
}

async function lookupSecurityIndex(flags, server, name) {
  if (flags['no-index']) return null;
  const { url } = resolveSettings(loadConfig());
  if (!url) return { error: 'no NoFly server configured - set NOFLY_URL or run nofly init --key nfy_live_…' };
  try {
    return await mcpLookup(url, mcpLookupId(server, name));
  } catch (error) {
    return { error: error.message };
  }
}

function printIndexSummary(index) {
  if (!index) return;
  if (index.found && index.scanned) {
    const colour = index.verdict === 'FAIL' ? red : index.verdict === 'REVIEW' ? yellow : green;
    const version = index.version ? dim(` @ ${index.version}`) : '';
    console.log(dim('    ── MCP Security Index: ') + bold(index.slug) + version + dim(' · verdict ') + colour(String(index.verdict)) + dim(` · risk ${index.riskScore} ──`));
    for (const finding of (index.findings || []).slice(0, MAX_FINDINGS_SHOWN)) {
      console.log(`    ${(SEV_COLOR[finding.severity] || dim)(String(finding.severity).padEnd(8))} ${finding.title} ${dim('(index)')}`);
    }
    printAlternatives(index.alternatives, 'mcp', '    ');
    return;
  }
  if (index.found && index.versionScanned === false) {
    const latest = index.latest?.version && index.latest?.verdict ? ` The latest scanned version, ${index.latest.version}, reads ${index.latest.verdict}.` : '';
    console.log(dim(`    MCP Security Index: found "${index.slug}" but version ${index.requestedVersion} has not been scanned.${latest} Using local checks only.`));
    return;
  }
  if (index.found && !index.scanned) {
    console.log(dim(`    MCP Security Index: found "${index.slug}" but it hasn't been scanned yet.`));
    return;
  }
  if (index.error) {
    console.log(dim(`    MCP Security Index: unavailable (${index.error}) - using local checks only.`));
    return;
  }
  console.log(dim('    MCP Security Index: not indexed - using local checks only.'));
}

function printVettingReport(name, localVerdict, index) {
  console.log(bold(cyan(`\n  Vetting MCP server "${name}"…`)));
  for (const finding of localVerdict.findings.slice(0, MAX_FINDINGS_SHOWN)) {
    console.log(`    ${SEV_COLOR[finding.severity](String(finding.severity).padEnd(8))} ${finding.title} ${dim('(local)')}`);
  }
  printIndexSummary(index);
}

const isMap = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function readConfigForList(configFile) {
  if (!fs.existsSync(configFile)) return {};
  let text;
  try {
    text = readRegularText(configFile);
  } catch (error) {
    return usageExit(`${configFile} could not be read (${readFailure(error)}).`);
  }
  if (!text.trim()) return {};
  let config;
  try {
    config = parseJsonc(text);
  } catch {
    return usageExit(`${configFile} is not valid JSON.`);
  }
  return isMap(config) ? config : usageExit(`${configFile} does not hold a JSON object.`);
}

function redactMapValues(value) {
  if (!isMap(value)) return value;
  return Object.fromEntries(Object.keys(value).map((key) => [key, '[redacted]']));
}

function safeConfigEntry(name, raw) {
  const safe = maskDeep(raw);
  if (!isMap(raw) || !isMap(safe)) return safe;

  const normalized = maskServerSecrets(normalizeServerEntry(name, raw));
  for (const key of ['env', 'envs', 'environment', 'headers', 'http_headers', 'httpHeaders']) {
    if (isMap(raw[key])) safe[key] = redactMapValues(raw[key]);
  }
  if (Array.isArray(raw.args)) safe.args = normalized.args;
  if (typeof raw.command === 'string') safe.command = normalized.command;
  if (Array.isArray(raw.command)) safe.command = [normalized.command, ...normalized.args];
  if (isMap(raw.command)) {
    const command = maskDeep(raw.command);
    if (isMap(raw.command.env)) command.env = redactMapValues(raw.command.env);
    if (Array.isArray(raw.command.args)) {
      command.args = maskServerSecrets({
        command: raw.command.path ?? raw.command.command ?? null,
        args: raw.command.args,
      }).args;
    }
    safe.command = command;
  }
  for (const key of ['url', 'httpUrl', 'serverUrl', 'uri', 'endpoint']) {
    if (typeof raw[key] === 'string') safe[key] = maskServerSecrets({ url: raw[key] }).url;
  }
  return safe;
}

function readConfigOrExit(configFile) {
  try {
    const config = readJsonFile(configFile);
    if (config && typeof config === 'object' && !Array.isArray(config)) return config;
    console.error(`${red('✗')} ${configFile} does not hold a JSON object - nothing was changed.`);
  } catch (error) {
    console.error(`${red('✗')} ${error.message}`);
  }
  return process.exit(EXIT_USAGE);
}

function writeServerEntry(configFile, name, server) {
  const config = readConfigOrExit(configFile);
  if (config.mcpServers !== undefined && (typeof config.mcpServers !== 'object' || config.mcpServers === null || Array.isArray(config.mcpServers))) {
    console.error(`${red('✗')} ${configFile} has an mcpServers value that is not an object - nothing was changed.`);
    process.exit(EXIT_USAGE);
  }
  config.mcpServers = config.mcpServers || {};
  const existed = Object.prototype.hasOwnProperty.call(config.mcpServers, name);
  put(config.mcpServers, name, server);
  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  writeJsonFile(configFile, config);
  return existed;
}

function outcomeNote(verdict) {
  if (verdict === 'FLAG') return yellow('  (flagged - review the findings above)');
  if (verdict === 'BLOCK') return red('  (forced past a BLOCK)');
  return green('  ✓ clean');
}

export async function cmdMcpAdd(flags, positional, configFile) {
  const name = positional[1];
  if (!name) usageExit(`Usage: ${bold('nofly mcp add <name> <command…>')}`);
  if (['__proto__', 'constructor', 'prototype'].includes(name)) usageExit(`"${name}" cannot be used as a server name - pick another name.`);

  const { server, tokens } = buildServerEntry(flags, positional);
  if (!server.url && !server.command) usageExit('Provide a launch command or --url.');
  assertUsableArguments(name, server, tokens);

  const candidate = JSON.stringify({ mcpServers: { [name]: server } }, null, 2);
  const { local: localVerdict } = await withMcpAdvisories(localGate(candidate, { kind: 'mcp', path: '.mcp.json' }), { content: candidate, path: '.mcp.json', kind: 'mcp', flags });
  const index = await lookupSecurityIndex(flags, server, name);
  const verdict = worstMcpVerdict(localVerdict.verdict, mcpIndexAlert(index));

  if (!flags.json) printVettingReport(name, localVerdict, index);

  if (verdict === 'BLOCK' && !flags.force) {
    if (flags.json) {
      console.log(JSON.stringify({
        installed: false, verdict, local: localVerdict.verdict, index, findings: localVerdict.findings,
      }, null, 2));
    } else {
      console.log(`\n  ${red('✗ Blocked - not installed.')} ${dim('Review the findings, or override with')} ${bold('--force')}${dim('.')}\n`);
    }
    process.exitCode = 1;
    return;
  }

  const existed = writeServerEntry(configFile, name, server);
  const relative = path.relative(process.cwd(), configFile).split(path.sep).join('/');

  if (flags.json) {
    console.log(JSON.stringify({
      installed: true, name, verdict, local: localVerdict.verdict, index, config: relative, updated: existed,
    }, null, 2));
    return;
  }
  console.log(`\n  ${green(existed ? '✓ Updated' : '✓ Added')} MCP server ${bold(name)} ${dim(`→ ${relative}`)}${outcomeNote(verdict)}\n`);
}

export function cmdMcpList(flags, configFile) {
  const config = readConfigForList(configFile);
  const configured = [config.mcpServers, config.servers].find(isMap) ?? {};
  const servers = Object.fromEntries(Object.entries(configured).map(([name, entry]) => [name, safeConfigEntry(name, entry)]));
  const names = Object.keys(servers);

  if (flags.json) {
    console.log(JSON.stringify({ config: configFile, servers }, null, 2));
    return;
  }

  const relative = path.relative(process.cwd(), configFile).split(path.sep).join('/');
  console.log(bold(cyan('\n  MCP servers')) + dim(` - ${relative}`));
  if (!names.length) {
    console.log(dim('  (none)\n'));
    return;
  }
  for (const name of names) {
    const entry = isMap(servers[name]) ? servers[name] : {};
    const launch = entry.url || [entry.command, ...(Array.isArray(entry.args) ? entry.args : [])].filter(Boolean).join(' ');
    console.log(`  ${green('●')} ${bold(name)} ${dim(launch)}`);
  }
  console.log('');
}
