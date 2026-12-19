import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { browserRoots } from '../src/inventory/discovery/browser-extensions.mjs';
import { discoverBrowserAssistants, readManagedPolicy } from '../src/inventory/discovery/browser-assistants.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-browser-ai-'));
const dir = (root, rel) => {
  const p = path.join(root, ...rel.split('/'));
  fs.mkdirSync(p, { recursive: true });
  return p;
};
const root = (browser, label, at) => ({ engine: 'chromium', browser, label, dir: at });

test('Brave Leo is reported wherever a Brave profile exists, on by default when no policy is set', () => {
  const home = tmp();
  const brave = dir(home, '.config/BraveSoftware/Brave-Browser');
  const policies = dir(home, 'etc/brave/policies/managed');
  fs.writeFileSync(path.join(policies, 'other.json'), JSON.stringify({ BraveRewardsDisabled: true }));
  const found = discoverBrowserAssistants({ roots: [root('brave', 'Brave', brave)], platform: 'linux', policyRoot: policies });
  assert.equal(found.length, 1);
  const leo = found[0];
  assert.equal(leo.type, 'AI_TOOL');
  assert.equal(leo.name, 'Brave Leo');
  assert.equal(leo.vendor, 'brave');
  assert.equal(leo.identifier, 'browser-assistant:brave');
  assert.equal(leo.metadata.categoryLabel, 'Built-In Browser Assistant');
  assert.equal(leo.metadata.aiFeature, 'built-in');
  assert.deepEqual(leo.metadata.builtInTo, ['Brave']);
  assert.equal(leo.metadata.state, 'on-by-default');
  assert.equal(leo.metadata.stateLabel, 'On By Default');
  assert.equal(leo.metadata.policyName, 'BraveAIChatEnabled');
  assert.equal(leo.metadata.policyRead, true);
  assert.equal(leo.metadata.policyFiles, undefined);
});

test('a managed BraveAIChatEnabled policy is read, and Leo turned off by it is not reported', () => {
  const home = tmp();
  const brave = dir(home, 'brave');
  const roots = [root('brave', 'Brave', brave), root('brave-beta', 'Brave Beta', dir(home, 'brave-beta'))];
  const on = dir(home, 'on');
  fs.writeFileSync(path.join(on, 'ai.json'), JSON.stringify({ BraveAIChatEnabled: true }));
  const enabled = discoverBrowserAssistants({ roots, platform: 'linux', policyRoot: on });
  assert.equal(enabled[0].metadata.state, 'enabled-by-policy');
  assert.equal(enabled[0].metadata.stateLabel, 'Turned On By Admin Policy');
  assert.deepEqual(enabled[0].metadata.policyFiles, [path.join(on, 'ai.json')]);
  assert.deepEqual(enabled[0].metadata.builtInTo, ['Brave', 'Brave Beta']);
  for (const value of [false, 0]) {
    const off = dir(home, `off-${value}`);
    fs.writeFileSync(path.join(off, 'ai.json'), JSON.stringify({ BraveAIChatEnabled: value }));
    assert.equal(discoverBrowserAssistants({ roots, platform: 'linux', policyRoot: off }).length, 0, `Leo off by ${JSON.stringify(value)} is not reported`);
  }
  const mixed = dir(home, 'mixed');
  fs.writeFileSync(path.join(mixed, 'a.json'), JSON.stringify({ BraveAIChatEnabled: true }));
  fs.writeFileSync(path.join(mixed, 'b.json'), JSON.stringify({ BraveAIChatEnabled: false }));
  assert.equal(discoverBrowserAssistants({ roots, platform: 'linux', policyRoot: mixed })[0].metadata.state, 'conflicting-policy');
});

test('a policy that cannot be read, or holds no usable value, is never taken as Leo turned off', () => {
  const home = tmp();
  const policies = dir(home, 'p');
  fs.writeFileSync(path.join(policies, 'broken.json'), '{ "BraveAIChatEnabled": false');
  fs.writeFileSync(path.join(policies, 'odd.json'), JSON.stringify({ BraveAIChatEnabled: 'no' }));
  fs.writeFileSync(path.join(policies, 'notes.txt'), 'BraveAIChatEnabled=0');
  assert.equal(readManagedPolicy({ name: 'BraveAIChatEnabled', defaultOn: true }, { platform: 'linux', root: policies }).state, 'on-by-default');
  assert.equal(readManagedPolicy({ name: 'BraveAIChatEnabled', defaultOn: true }, { platform: 'linux', root: path.join(home, 'missing') }).state, 'on-by-default');
  const mac = readManagedPolicy({ name: 'BraveAIChatEnabled', linux: '/etc/brave/policies/managed', defaultOn: true }, { platform: 'darwin' });
  assert.equal(mac.read, false);
  assert.equal(mac.state, 'policy-not-read');
  const win = discoverBrowserAssistants({ roots: [root('brave', 'Brave', dir(home, 'win-brave'))], platform: 'win32' });
  assert.equal(win[0].metadata.state, 'policy-not-read');
  assert.equal(win[0].metadata.policyRead, false);
});

test('Opera AI, formerly Aria, is reported wherever an Opera or Opera GX profile exists', () => {
  const home = tmp();
  const roots = [root('opera', 'Opera', dir(home, 'opera')), root('opera-gx', 'Opera GX', dir(home, 'opera-gx'))];
  const found = discoverBrowserAssistants({ roots, platform: 'darwin' });
  assert.equal(found.length, 1);
  const opera = found[0];
  assert.equal(opera.name, 'Opera AI');
  assert.equal(opera.vendor, 'opera');
  assert.ok(opera.metadata.aka.includes('Opera Aria'));
  assert.deepEqual(opera.metadata.builtInTo, ['Opera', 'Opera GX']);
  assert.equal(opera.metadata.state, 'setting-not-read');
  assert.equal(opera.metadata.stateLabel, 'Browser Setting Not Read');
  assert.equal(opera.metadata.policyName, undefined);
});

test('every reported state carries a Title Case label', () => {
  const home = tmp();
  const roots = [root('brave', 'Brave', dir(home, 'b')), root('opera', 'Opera', dir(home, 'o'))];
  const mixed = dir(home, 'mixed');
  fs.writeFileSync(path.join(mixed, 'a.json'), JSON.stringify({ BraveAIChatEnabled: true }));
  fs.writeFileSync(path.join(mixed, 'b.json'), JSON.stringify({ BraveAIChatEnabled: false }));
  const runs = [
    discoverBrowserAssistants({ roots, platform: 'linux', policyRoot: mixed }),
    discoverBrowserAssistants({ roots, platform: 'darwin' }),
    discoverBrowserAssistants({ roots, platform: 'linux', policyRoot: dir(home, 'empty') }),
  ];
  for (const asset of runs.flat()) {
    assert.match(asset.metadata.stateLabel, /^[A-Z][a-z]*(?: (?:[A-Z][a-z]*|OS))*$/, asset.metadata.state);
    assert.equal(asset.metadata.browsers, undefined);
    assert.equal(asset.metadata.policy, undefined);
  }
});

test('no built-in assistant is reported for other browsers, absent profiles or look-alike folders', () => {
  const home = tmp();
  const chrome = dir(home, 'chrome');
  assert.deepEqual(discoverBrowserAssistants({ roots: [root('chrome', 'Google Chrome', chrome), root('edge', 'Microsoft Edge', dir(home, 'edge'))], platform: 'linux', policyRoot: dir(home, 'none') }), []);
  assert.deepEqual(discoverBrowserAssistants({ roots: [root('brave', 'Brave', path.join(home, 'never-created')), root('opera', 'Opera', path.join(home, 'gone'))], platform: 'linux' }), []);
  dir(home, '.config/BraveSoftware/Brave-Browser-Fork');
  dir(home, '.config/opera-neon');
  assert.deepEqual(discoverBrowserAssistants({ home, platform: 'linux', policyRoot: dir(home, 'none2') }), []);
  dir(home, '.config/BraveSoftware/Brave-Browser');
  const real = discoverBrowserAssistants({ home, platform: 'linux', policyRoot: dir(home, 'none3') });
  assert.deepEqual(real.map((a) => a.name), ['Brave Leo']);
  assert.equal(browserRoots({ home, platform: 'linux' }).some((r) => r.browser === 'brave'), true);
});
