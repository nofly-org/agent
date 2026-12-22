import path from 'node:path';
import { readJson } from '../discovery/fs-read.mjs';
import { changedAt, inside, isMachineConfig, loadersOf, projectConfigReader, projectOf } from './configs.mjs';
import { matchServers, splitServer } from './names.mjs';
import { configuredSince, sourceOf, toolsOf, unread, useOf } from './summary.mjs';

const BUILT_IN = { 'claude-code': new Set(['ide', 'claude-in-chrome', 'computer-use']), codex: new Set(['codex_apps']) };

function clientsOf({ vendor, metadata }) {
  const { clients, configFile } = metadata ?? {};
  return Array.isArray(clients) && clients.length ? clients : [{ vendor, configFile }];
}

function pluginNameReader() {
  const known = new Map();
  return ({ configFile = '' }) => {
    const dir = path.dirname(configFile);
    if (!known.has(dir)) known.set(dir, readJson(path.join(dir, '.claude-plugin', 'plugin.json'))?.name);
    return known.get(dir);
  };
}

function namesOf(owner, client, pluginName) {
  const name = client.name ?? owner.asset.name;
  const plugin = pluginName(client);
  return plugin ? [name, `plugin:${plugin}:${name}`] : [name];
}

function chooseServers(found, { vendor, row, home, namedInProject }) {
  const here = found.filter(({ client }) => row.cwd && projectOf(client) !== home && inside(projectOf(client), row.cwd));
  if (here.length) return { chosen: here, sure: true };
  const machine = found.filter(({ client }) => isMachineConfig(client, home));
  if (machine.length) return { chosen: machine, sure: true };
  return namedInProject(vendor, row.cwd, found[0].name) ? { chosen: [], sure: true } : { chosen: found, sure: false };
}

export function creditServers({ assets, readings, ctx }) {
  const { home, now } = ctx;
  const namedInProject = projectConfigReader();
  const pluginName = pluginNameReader();
  const owners = assets.filter((a) => a.type === 'MCP_SERVER').map((asset) => ({
    asset,
    clients: clientsOf(asset).map((client) => ({ ...client, loaders: loadersOf(client, ctx) })),
    rows: [],
    shared: false,
  }));
  const named = owners.flatMap((owner) => owner.clients.flatMap((client) => namesOf(owner, client, pluginName).map((name) => ({ name, owner, client }))));
  const calls = [];
  for (const [vendor, reading] of readings) {
    const loaded = named.filter(({ client }) => client.loaders.some((loader) => loader.vendor === vendor));
    for (const row of reading.rows.filter((r) => r.kind === 'server')) {
      const { found, tool } = matchServers(vendor, row, loaded);
      const split = splitServer(vendor, row);
      if (split && !BUILT_IN[vendor]?.has(split.server)) {
        calls.push({ ...row, ...split, vendor, configured: found.length > 0 || namedInProject(vendor, row.cwd, split.server) });
      }
      if (!found.length) continue;
      const { chosen, sure } = chooseServers(found, { vendor, row, home, namedInProject });
      const credited = new Set(chosen.map(({ owner }) => owner));
      for (const owner of credited) {
        owner.rows.push({ ...row, tool });
        owner.shared ||= !sure || credited.size > 1;
      }
    }
  }
  const useOfServer = ({ clients, rows, shared }) => {
    const loaders = clients.flatMap((client) => client.loaders);
    if (!loaders.length) return unread('not-installed');
    const sources = loaders.map(({ vendor, blind }) => (blind ? { vendor, ...unread('not-supported') } : sourceOf(vendor, 'server', readings)));
    return { ...useOf(sources, rows, { also: shared ? ['shared-name'] : [] }), ...toolsOf(rows), ...configuredSince(clients.map(changedAt), now) };
  };
  return { use: new Map(owners.map((owner) => [owner.asset, useOfServer(owner)])), calls };
}
