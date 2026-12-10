import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { discoverJetbrainsPlugins, jetbrainsPluginRoots, pluginDescriptor } from '../src/inventory/discovery/jetbrains-plugins.mjs';
import { openZipFile } from '../src/core/zip-lite.mjs';
import { discoverAll } from '../src/inventory/discovery.mjs';

function home() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-jb-'));
}

function pluginsRoot(h, vendorDir, ide) {
  if (process.platform === 'win32') return path.join(h, 'AppData', 'Roaming', vendorDir, ide, 'plugins');
  if (process.platform === 'darwin') return path.join(h, 'Library', 'Application Support', vendorDir, ide, 'plugins');
  return path.join(h, '.local', 'share', vendorDir, ide);
}

// zlib.crc32 arrived in Node 20.15 and 22.2, and package.json still promises Node 18, so the fixtures carry their own.
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf);
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function jar(file, entries) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const raw = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data, 'latin1');
    const method = e.store ? 0 : 8;
    const body = method ? zlib.deflateRawSync(raw) : raw;
    const crc = crc32(raw);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(body.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(name.length, 26);
    locals.push(lh, name, body);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(body.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(name.length, 28);
    ch.writeUInt32LE(offset, 42);
    central.push(ch, name);
    offset += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([...locals, cd, eocd]));
}

const cls = (strings) => Buffer.from(`\xca\xfe\xba\xbe\x00\x00\x00\x41${strings.map((s) => `\x01\x00${String.fromCharCode(s.length)}${s}`).join('')}\x07\x00\x02`, 'latin1');

const descriptor = (id, extra = '') => `<?xml version="1.0" encoding="UTF-8"?>
<idea-plugin>
  <!-- <id>commented.out</id> -->
  <id>${id}</id>
  <name>Acme &amp; Co Assistant</name>
  <version>2.4.1</version>
  <vendor url="https://acme.dev" email="dev@acme.dev">Acme Labs</vendor>
  <idea-version since-build="252" until-build="252.*"/>
  <description><![CDATA[<name>Not The Name</name> calls https://described.example.net]]></description>
  <depends>com.intellij.modules.platform</depends>
  <depends>com.intellij.ml.llm</depends>
  <depends optional="true" config-file="git.xml">Git4Idea</depends>
  <extensions defaultExtensionNs="com.intellij">
    <toolWindow id="Acme" factoryClass="dev.acme.Factory"/>
    <applicationService serviceImplementation="dev.acme.Settings"/>
  </extensions>
  <extensions defaultExtensionNs="com.intellij.ml.llm">
    <chatContextProvider implementation="dev.acme.Ctx"/>
  </extensions>
  ${extra}
</idea-plugin>`;

const OWN_CLASS = cls([
  'https://api.openai.com/v1/chat/completions',
  'com/intellij/ide/passwordSafe/PasswordSafe',
  'com/intellij/openapi/fileEditor/FileEditorManager',
  'java/net/http/HttpClient',
]);

function plugin(root, dir, entries, extraJars = {}) {
  jar(path.join(root, dir, 'lib', `${dir}.jar`), entries);
  for (const [name, list] of Object.entries(extraJars)) jar(path.join(root, dir, 'lib', name), list);
}

test('a plugin is read for its descriptor, what its own code reads and the hosts it names', () => {
  const h = home();
  const root = pluginsRoot(h, 'JetBrains', 'IntelliJIdea2025.2');
  plugin(
    root,
    'acme-assistant',
    [
      { name: 'META-INF/plugin.xml', data: descriptor('dev.acme.assistant') },
      { name: 'dev/acme/Assistant.class', data: OWN_CLASS },
      { name: 'okhttp3/internal/Hosts.class', data: cls(['https://library.example.org/x']) },
      { name: 'dev/acme/settings.properties', data: 'endpoint=https://relay.acme.dev/v1\n', store: true },
    ],
    { 'kotlin-stdlib.jar': [{ name: 'kotlin/Unit.class', data: cls(['https://kotlinlang.org']) }] },
  );
  const found = discoverJetbrainsPlugins({ home: h });
  assert.equal(found.length, 1);
  const [a] = found;
  const m = a.metadata;
  assert.equal(a.type, 'AI_TOOL');
  assert.equal(a.name, 'dev.acme.assistant');
  assert.equal(a.identifier, path.join(root, 'acme-assistant'));
  assert.equal(m.category, 'ide-extension');
  assert.equal(m.store, 'jetbrains');
  assert.equal(m.editor, 'IntelliJIdea2025.2');
  assert.equal(m.ideVendor, 'jetbrains');
  assert.equal(m.extensionId, 'dev.acme.assistant');
  assert.equal(m.displayName, 'Acme & Co Assistant');
  assert.equal(m.version, '2.4.1');
  assert.equal(m.publisherDisplayName, 'Acme Labs');
  assert.equal(m.vendorUrl, 'https://acme.dev');
  assert.equal(m.sinceBuild, '252');
  assert.equal(m.untilBuild, '252.*');
  assert.deepEqual(m.pulls, ['com.intellij.ml.llm']);
  assert.deepEqual(m.extensionNamespaces, ['com.intellij', 'com.intellij.ml.llm']);
  assert.ok(['toolWindow', 'applicationService', 'chatContextProvider'].every((c) => m.contributes.includes(c)));
  assert.ok(m.hosts.includes('api.openai.com') && m.hosts.includes('relay.acme.dev'));
  assert.ok(!m.hosts.includes('library.example.org') && !m.hosts.includes('kotlinlang.org') && !m.hosts.includes('described.example.net'));
  assert.ok(m.reads.includes('secret-storage') && m.reads.includes('open-documents'));
  assert.deepEqual(m.can, ['network']);
  assert.equal(m.bundleRead, 'complete');
  assert.equal(m.manifest, undefined);
});

test('only the newest version of each IDE is read, and each product separately', () => {
  const h = home();
  plugin(pluginsRoot(h, 'JetBrains', 'IntelliJIdea2025.1'), 'old-plugin', [{ name: 'META-INF/plugin.xml', data: descriptor('dev.acme.old') }]);
  plugin(pluginsRoot(h, 'JetBrains', 'IntelliJIdea2025.2'), 'new-plugin', [{ name: 'META-INF/plugin.xml', data: descriptor('dev.acme.new') }]);
  plugin(pluginsRoot(h, 'JetBrains', 'PyCharm2024.3'), 'py-plugin', [{ name: 'META-INF/plugin.xml', data: descriptor('dev.acme.py') }]);
  fs.mkdirSync(path.join(path.dirname(pluginsRoot(h, 'JetBrains', 'Toolbox')), 'consentOptions'), { recursive: true });
  const ids = discoverJetbrainsPlugins({ home: h }).map((a) => a.name).sort();
  assert.deepEqual(ids, ['dev.acme.new', 'dev.acme.py']);
  assert.deepEqual(jetbrainsPluginRoots({ home: h }).map((r) => r.ide).sort(), ['IntelliJIdea2025.2', 'PyCharm2024.3']);
});

test('a newer IDE with no plugins does not fall back to an older one', () => {
  const h = home();
  plugin(pluginsRoot(h, 'JetBrains', 'WebStorm2025.1'), 'stale', [{ name: 'META-INF/plugin.xml', data: descriptor('dev.acme.stale') }]);
  const newer = pluginsRoot(h, 'JetBrains', 'WebStorm2025.2');
  fs.mkdirSync(process.platform === 'win32' || process.platform === 'darwin' ? path.dirname(newer) : newer, { recursive: true });
  const ids = discoverJetbrainsPlugins({ home: h }).map((a) => a.name);
  assert.ok(!ids.includes('dev.acme.stale'));
});

test('a single-jar plugin is read; a folder with no jars and a hidden folder are not plugins', () => {
  const h = home();
  const root = pluginsRoot(h, 'JetBrains', 'GoLand2025.2');
  jar(path.join(root, 'solo.jar'), [{ name: 'META-INF/plugin.xml', data: descriptor('dev.acme.solo') }]);
  fs.mkdirSync(path.join(root, 'empty-dir', 'lib'), { recursive: true });
  plugin(path.join(root, '.cache'), 'hidden', [{ name: 'META-INF/plugin.xml', data: descriptor('dev.acme.hidden') }]);
  const ids = discoverJetbrainsPlugins({ home: h }).map((a) => a.name);
  assert.deepEqual(ids, ['dev.acme.solo']);
});

test('a jar with no descriptor and a corrupt jar are reported unread, never clean', () => {
  const h = home();
  const root = pluginsRoot(h, 'JetBrains', 'Rider2025.2');
  plugin(root, 'no-descriptor', [{ name: 'dev/acme/A.class', data: OWN_CLASS }]);
  fs.mkdirSync(path.join(root, 'broken', 'lib'), { recursive: true });
  fs.writeFileSync(path.join(root, 'broken', 'lib', 'broken.jar'), Buffer.from('not a zip at all, just bytes'));
  const byDir = Object.fromEntries(discoverJetbrainsPlugins({ home: h }).map((a) => [path.basename(a.identifier), a.metadata]));
  assert.equal(byDir['no-descriptor'].manifest, 'unread');
  assert.equal(byDir['no-descriptor'].extensionId, undefined);
  assert.ok(byDir['no-descriptor'].hosts.includes('api.openai.com'));
  assert.equal(byDir.broken.manifest, 'unread');
  assert.equal(byDir.broken.bundleRead, 'unread');
});

test('past the wall-clock budget nothing is read and the row says so', () => {
  const h = home();
  plugin(pluginsRoot(h, 'JetBrains', 'CLion2025.2'), 'late', [
    { name: 'META-INF/plugin.xml', data: descriptor('dev.acme.late') },
    { name: 'dev/acme/A.class', data: OWN_CLASS },
  ]);
  const [a] = discoverJetbrainsPlugins({ home: h, budgetMs: -1 });
  assert.equal(a.metadata.manifest, 'skipped');
  assert.equal(a.metadata.bundleRead, 'skipped');
  assert.equal(a.metadata.hosts, undefined);
});

test('Android Studio plugins are read under Google, and other Google folders are not IDEs', () => {
  const h = home();
  plugin(pluginsRoot(h, 'Google', 'AndroidStudio2025.1'), 'droid', [{ name: 'META-INF/plugin.xml', data: descriptor('dev.acme.droid') }]);
  plugin(pluginsRoot(h, 'Google', 'Chrome2025.1'), 'not-ide', [{ name: 'META-INF/plugin.xml', data: descriptor('dev.acme.chrome') }]);
  const found = discoverJetbrainsPlugins({ home: h });
  assert.deepEqual(found.map((a) => a.name), ['dev.acme.droid']);
  assert.equal(found[0].metadata.ideVendor, 'google');
  assert.equal(found[0].metadata.editor, 'AndroidStudio2025.1');
});

test('the descriptor reader: comments, v2 dependencies, nested names and a missing id', () => {
  const v2 = pluginDescriptor(`<idea-plugin>
    <name>Fallback Id Plugin</name>
    <dependencies><plugin id="com.intellij.mcpServer"/><module name="intellij.platform.vcs"/><plugin id='org.jetbrains.plugins.terminal'/></dependencies>
    <extensions xmlns="com.intellij.mcpServer"><mcpTool implementation="dev.acme.Tool"/></extensions>
  </idea-plugin>`);
  assert.equal(v2.id, 'Fallback Id Plugin');
  assert.deepEqual(v2.depends, ['com.intellij.mcpServer', 'org.jetbrains.plugins.terminal']);
  assert.deepEqual(v2.extensionNamespaces, ['com.intellij.mcpServer']);
  assert.deepEqual(v2.contributes, ['mcpTool']);
  assert.equal(v2.vendor, null);
  assert.equal(pluginDescriptor('<plugin><id>x</id></plugin>'), null);
  assert.equal(pluginDescriptor('<idea-plugin><!-- <id>x</id> --></idea-plugin>'), null);
});

test('the positional zip reader reads one entry without loading the archive and refuses what it cannot bound', () => {
  const dir = home();
  const file = path.join(dir, 'a.jar');
  jar(file, [
    { name: 'META-INF/plugin.xml', data: '<idea-plugin><id>z</id></idea-plugin>' },
    { name: 'big.txt', data: 'x'.repeat(5000) },
  ]);
  const zip = openZipFile(file);
  try {
    assert.equal(zip.entries.length, 2);
    assert.equal(zip.read(zip.entries[0]).toString('utf8'), '<idea-plugin><id>z</id></idea-plugin>');
    assert.equal(zip.read(zip.entries[1], { maxBytes: 100 }), null);
    assert.equal(zip.read(zip.entries[1], { maxBytes: 10_000 }).length, 5000);
  } finally {
    zip.close();
  }
  fs.writeFileSync(path.join(dir, 'b.jar'), Buffer.alloc(10));
  assert.equal(openZipFile(path.join(dir, 'b.jar')), null);
  assert.equal(openZipFile(path.join(dir, 'missing.jar')), null);
});

test('discovery includes IDE plugins by default and leaves them out when asked', () => {
  const h = home();
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-jb-repo-'));
  plugin(pluginsRoot(h, 'JetBrains', 'IntelliJIdea2025.2'), 'acme-assistant', [
    { name: 'META-INF/plugin.xml', data: descriptor('dev.acme.assistant') },
  ]);
  const withExt = discoverAll([repo], { home: h, autoExpand: false });
  const without = discoverAll([repo], { home: h, autoExpand: false, extensions: false });
  assert.ok(withExt.some((a) => a.metadata?.store === 'jetbrains' && a.name === 'dev.acme.assistant'));
  assert.ok(!without.some((a) => a.metadata?.store === 'jetbrains'));
});
