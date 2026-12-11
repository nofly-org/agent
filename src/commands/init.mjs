import os from 'node:os';
import { api, machineInfo } from '../core/api-client.mjs';
import { CONFIG_FILE, MACHINE_CONFIG_FILE, SENT_WHEN_ENROLLED, getMachineId, loadMachineConfig, loadUserConfig, markMachineConfig, parseBackendUrl, saveConfig, saveMachineConfig } from '../core/config.mjs';
import { EXIT_USAGE } from '../core/exit-codes.mjs';
import { bold, dim, green, red, yellow } from '../core/terminal.mjs';
import { isPrivileged } from '../core/user-homes.mjs';

const SERVER_FIELDS = ['apiKey', 'url', 'agentCredentials'];
const named = (v) => typeof v === 'string' && v.trim() !== '';

function cmdInitOff(flags) {
  const file = flags.machine ? MACHINE_CONFIG_FILE : CONFIG_FILE;
  const cfg = flags.machine ? loadMachineConfig() ?? {} : loadUserConfig();
  const was = named(cfg.url) ? cfg.url : null;
  if (SERVER_FIELDS.some((k) => cfg[k] !== undefined)) {
    for (const k of SERVER_FIELDS) delete cfg[k];
    if (flags.machine) saveMachineConfig(cfg);
    else saveConfig(cfg);
    console.log(`${green('✓')} The NoFly hooks on this machine no longer send anything to ${bold(was ?? 'a NoFly server')} - the server address and key were removed from ${bold(file)}.`);
    console.log(dim('  They keep screening on this machine. Enroll again with nofly init --key nfy_… --url <backend>.'));
  } else {
    console.log(dim(`  Nothing to stop: ${file} names no NoFly server.`));
  }
  const env = ['NOFLY_URL', 'NOFLY_API_KEY'].filter((k) => named(process.env[k]));
  if (env.length) console.log(`${yellow('!')} ${env.join(' and ')} ${env.length > 1 ? 'are' : 'is'} set in this shell, so whatever runs with ${env.length > 1 ? 'them' : 'it'} still sends to a NoFly server - unset ${env.length > 1 ? 'them' : 'it'} too.`);
  const machine = flags.machine ? null : loadMachineConfig();
  if (named(machine?.url) && named(machine?.apiKey)) {
    console.log(`${yellow('!')} ${MACHINE_CONFIG_FILE} enrolls every user of this machine with ${bold(machine.url)}; an administrator stops that with ${bold('nofly init --off --machine')}.`);
  }
}

export async function cmdInit(flags) {
  if (flags.machine && !isPrivileged()) {
    console.error(red('✗') + ' ' + bold(`nofly init ${flags.off ? '--off ' : ''}--machine`) + ` writes ${MACHINE_CONFIG_FILE} and must run as root (sudo) or an elevated Administrator.`);
    process.exit(EXIT_USAGE);
  }
  if (flags.off) return cmdInitOff(flags);
  const cfg = flags.machine ? markMachineConfig(loadMachineConfig() ?? {}) : loadUserConfig();
  const key = String(flags.key || process.env.NOFLY_API_KEY || '').trim();
  const rawUrl = flags.url || process.env.NOFLY_URL || cfg.url || (flags.machine ? '' : loadMachineConfig()?.url) || '';
  if (!key) {
    console.error(red('✗') + ' Missing API key. Run: ' + bold('nofly init --key nfy_live_… --url <your backend>'));
    process.exit(EXIT_USAGE);
  }
  if (!/^(?:nfy|shm|dgx)_[A-Za-z0-9_-]+$/.test(key)) {
    console.error(red('✗') + ' That does not look like a NoFly API key (they start with nfy_). Copy it from the platform → Settings → API Keys.');
    process.exit(EXIT_USAGE);
  }
  if (!rawUrl) {
    console.error(red('✗') + ' Missing backend URL. Run: ' + bold('nofly init --key nfy_live_… --url <your backend>'));
    process.exit(EXIT_USAGE);
  }
  const parsed = parseBackendUrl(rawUrl);
  if (parsed.error) {
    console.error(`${red('✗')} ${parsed.error}`);
    process.exit(EXIT_USAGE);
  }
  const { url } = parsed;
  if (parsed.cleartext) console.error(`  ${yellow('⚠')} ${dim(`${url} is plain http to another machine - your API key will cross the network unencrypted. Use https.`)}`);
  getMachineId(cfg);
  const machine = machineInfo(cfg);
  process.stdout.write(dim('Enrolling this machine… '));
  try {
    const res = await api(url, key, '/agent/enroll', { machine });
    cfg.apiKey = key;
    cfg.url = url;
    saveConfig(cfg);
    console.log(green('done'));
    console.log(`  ${green('✓')} Enrolled ${bold(os.hostname())} into org ${bold(res.org?.name ?? '?')}`);
    console.log(`  ${dim('Config saved to ' + (flags.machine ? MACHINE_CONFIG_FILE : CONFIG_FILE))}`);
    console.log(`  ${yellow('!')} From now on the NoFly hooks on this machine${flags.machine ? ', for every user,' : ''} send ${SENT_WHEN_ENROLLED} to ${bold(url)} for screening.`);
    console.log(`    ${dim('Stop sending with')} ${bold(`nofly init --off${flags.machine ? ' --machine' : ''}`)}${dim('; the hooks keep screening on this machine.')}`);
    console.log(`\n  Next: ${bold(flags.machine ? 'nofly schedule install --all-users' : 'nofly report')} to send your first inventory.`);
  } catch (e) {
    console.log(red('failed'));
    console.error(`  ${red('✗')} ${e.message}`);
    process.exit(1);
  }
}
