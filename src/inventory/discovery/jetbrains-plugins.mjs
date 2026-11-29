import fs from 'node:fs';
import path from 'node:path';
import { openZipFile } from '../../core/zip-lite.mjs';
import { PLAT, userDirs } from './platform.mjs';
import { EXTENSION_SCAN_BUDGET_MS, MAX_BUNDLE_BYTES, MAX_EXTENSIONS, MAX_TOTAL_BUNDLE_BYTES, bundleFacts } from './ide-extensions.mjs';

const PRODUCT_DIR = /^([A-Za-z][A-Za-z-]*?)(\d{4})\.(\d{1,2})$/;
const IDE_VENDORS = [
  { dir: 'JetBrains', vendor: 'jetbrains', product: /./ },
  { dir: 'Google', vendor: 'google', product: /^AndroidStudio/ },
];
const MAX_JARS = 120;
const MAX_DIRECTORY_BYTES = 1024 * 1024;
const MAX_DESCRIPTOR_BYTES = 512 * 1024;
const MAX_DEPENDS = 30;
const MAX_CONTRIBUTES = 40;
const MAX_NAMESPACES = 20;
const SCANNED_ENTRY = /\.(?:class|properties|json|xml|ya?ml|txt|conf|js)$/i;
const LIBRARY_ENTRY =
  /^(?:kotlin|kotlinx|okhttp3|okio|retrofit2|javax|jakarta|com\/fasterxml|com\/google\/(?:gson|protobuf|common|errorprone)|org\/(?:apache|slf4j|bouncycastle|yaml|json|jetbrains\/annotations|intellij\/lang\/annotations)|io\/(?:ktor|netty|grpc|reactivex)|ch\/qos|net\/bytebuddy|META-INF\/(?:maven|versions))\//;
const DESCRIPTOR = 'meta-inf/plugin.xml';
const PLATFORM_DEPENDENCY = /^com\.intellij(?:\.modules\..+)?$/;

export const JVM_READ_SIGNALS = [
  ['credential-files', /(?:^|[^\w$])\.(?:ssh|aws|kube|docker|azure|gnupg)[\\/]|\.netrc\b|\.git-credentials\b|\bid_(?:rsa|ed25519|ecdsa)\b/],
  ['secret-storage', /com\/intellij\/(?:credentialStore\/|ide\/passwordSafe\/PasswordSafe)/],
  ['clipboard', /com\/intellij\/openapi\/ide\/CopyPasteManager|java\/awt\/datatransfer\/Clipboard/],
  ['terminal', /org\/jetbrains\/plugins\/terminal\/|com\/jediterm\//],
  ['workspace-files', /com\/intellij\/openapi\/vfs\/(?:VfsUtil|VirtualFileManager)|com\/intellij\/psi\/search\/FilenameIndex|com\/intellij\/openapi\/roots\/ProjectFileIndex/],
  ['open-documents', /com\/intellij\/openapi\/fileEditor\/FileEditorManager|com\/intellij\/openapi\/editor\/(?:EditorFactory|event\/DocumentListener)/],
  ['language-models', /com\/intellij\/ml\/llm\//],
];

export const JVM_CAN_SIGNALS = [
  ['network', /java\/net\/(?:HttpURLConnection|http\/HttpClient|Socket\b)|okhttp3\/OkHttpClient|com\/intellij\/util\/io\/HttpRequests|io\/ktor\/client\/|org\/apache\/hc\/client5\/|org\/apache\/http\/client\//],
  ['exec', /java\/lang\/ProcessBuilder|com\/intellij\/execution\/configurations\/GeneralCommandLine|com\/intellij\/execution\/process\/OSProcessHandler/],
];

function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function dataRoot(HOME, own) {
  if (PLAT === 'win32') return null;
  if (PLAT === 'darwin') return path.join(HOME, 'Library', 'Application Support');
  return own && process.env.XDG_DATA_HOME ? process.env.XDG_DATA_HOME : path.join(HOME, '.local', 'share');
}

export function jetbrainsPluginRoots({ home } = {}) {
  const { HOME, APPDATA, own } = userDirs(home);
  const base = PLAT === 'win32' ? APPDATA : dataRoot(HOME, own);
  const nested = PLAT === 'win32' || PLAT === 'darwin';
  const newest = new Map();
  for (const v of IDE_VENDORS) {
    const dir = path.join(base, v.dir);
    let names = [];
    try {
      names = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      const m = PRODUCT_DIR.exec(name);
      if (!m || !v.product.test(m[1]) || !isDir(path.join(dir, name))) continue;
      const rank = Number(m[2]) * 100 + Number(m[3]);
      const key = `${v.vendor}/${m[1]}`;
      const prior = newest.get(key);
      if (!prior || rank > prior.rank) newest.set(key, { ide: name, product: m[1], vendor: v.vendor, root: nested ? path.join(dir, name, 'plugins') : path.join(dir, name), rank });
    }
  }
  return [...newest.values()].filter((r) => isDir(r.root)).map(({ rank, ...r }) => r);
}

export function installedJetbrainsPlugins(root) {
  let dirents = [];
  try {
    dirents = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const d of dirents) {
    if (d.name.startsWith('.')) continue;
    const at = path.join(root, d.name);
    if (d.isDirectory()) {
      let jars = [];
      try {
        jars = fs.readdirSync(path.join(at, 'lib')).filter((n) => n.toLowerCase().endsWith('.jar'));
      } catch {
        continue;
      }
      if (!jars.length) continue;
      const own = `${d.name.toLowerCase()}.jar`;
      jars.sort((a, b) => Number(b.toLowerCase() === own) - Number(a.toLowerCase() === own) || a.localeCompare(b));
      out.push({ dir: at, jars: jars.slice(0, MAX_JARS).map((n) => path.join(at, 'lib', n)), jarsTruncated: jars.length > MAX_JARS });
    } else if (d.isFile() && d.name.toLowerCase().endsWith('.jar')) {
      out.push({ dir: at, jars: [at], jarsTruncated: false });
    }
  }
  return out;
}

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function xmlText(s) {
  return String(s ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, e) => ENTITY[e])
    .replace(/\s+/g, ' ')
    .trim();
}

function tagText(xml, tag, cap) {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]{0,${cap * 4}}?)</${tag}>`).exec(xml);
  const v = m ? xmlText(m[1]).slice(0, cap) : '';
  return v || null;
}

function attr(src, name) {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]{0,300})"|'([^']{0,300})')`).exec(src);
  return m ? xmlText(m[1] ?? m[2]) || null : null;
}

export function pluginDescriptor(xml) {
  const body = String(xml ?? '').replace(/<!--[\s\S]*?-->/g, '');
  if (!/<idea-plugin\b/.test(body)) return null;
  const top = body.replace(/<(extensions|extensionPoints|actions|applicationListeners|projectListeners|description|change-notes|content|dependencies)\b[\s\S]*?<\/\1>/g, '');
  const name = tagText(top, 'name', 120);
  const id = tagText(top, 'id', 200) ?? name;
  if (!id) return null;
  const vendor = /<vendor\b([^>]*)>([\s\S]{0,800}?)<\/vendor>/.exec(top) ?? /<vendor\b([^>]*)\/>/.exec(top);
  const ideaVersion = /<idea-version\b([^>]*)\/?>/.exec(top);
  const depends = new Set();
  for (const m of body.matchAll(/<depends\b([^>]*)>([^<]{1,200})<\/depends>/g)) {
    if (attr(m[1], 'optional') !== 'true') depends.add(xmlText(m[2]));
  }
  for (const block of body.matchAll(/<dependencies\b[^>]*>([\s\S]*?)<\/dependencies>/g)) {
    for (const m of block[1].matchAll(/<plugin\b([^>]*)\/?>/g)) {
      const dep = attr(m[1], 'id');
      if (dep) depends.add(dep);
    }
  }
  const namespaces = new Set();
  const contributes = new Set();
  for (const m of body.matchAll(/<extensions\b([^>]*)>([\s\S]*?)<\/extensions>/g)) {
    const ns = attr(m[1], 'defaultExtensionNs') ?? attr(m[1], 'xmlns');
    if (ns) namespaces.add(ns);
    for (const t of m[2].matchAll(/<([A-Za-z][\w.-]{0,80})\b/g)) contributes.add(t[1]);
  }
  return {
    id: id.slice(0, 200),
    name,
    version: tagText(top, 'version', 40),
    vendor: vendor ? xmlText(vendor[2] ?? '').slice(0, 80) || null : null,
    vendorUrl: vendor ? attr(vendor[1], 'url') : null,
    sinceBuild: ideaVersion ? attr(ideaVersion[1], 'since-build') : null,
    untilBuild: ideaVersion ? attr(ideaVersion[1], 'until-build') : null,
    depends: [...depends].filter((d) => !PLATFORM_DEPENDENCY.test(d)).slice(0, MAX_DEPENDS),
    extensionNamespaces: [...namespaces].slice(0, MAX_NAMESPACES),
    contributes: [...contributes].slice(0, MAX_CONTRIBUTES),
  };
}

function readPluginJars(plugin, budget) {
  let descriptor = null;
  let unreadJars = 0;
  let cut = false;
  let timedOut = false;
  let oversize = false;
  let scannedEntries = 0;
  let room = Math.min(MAX_BUNDLE_BYTES, Math.max(0, budget.bytes));
  const chunks = [];
  for (const jar of plugin.jars) {
    if (descriptor && (cut || room <= 0)) break;
    if (Date.now() > budget.deadline) {
      timedOut = true;
      break;
    }
    const zip = openZipFile(jar, { maxDirectoryBytes: MAX_DIRECTORY_BYTES });
    if (!zip) {
      unreadJars++;
      continue;
    }
    try {
      budget.bytes -= zip.directoryBytes;
      if (!descriptor) {
        const entry = zip.entries.find((e) => e.path.toLowerCase() === DESCRIPTOR);
        const buf = entry ? zip.read(entry, { maxBytes: MAX_DESCRIPTOR_BYTES }) : null;
        if (buf) descriptor = pluginDescriptor(buf.toString('utf8'));
      }
      for (const e of zip.entries) {
        if (room <= 0) {
          cut = true;
          break;
        }
        if (e.directory || !SCANNED_ENTRY.test(e.path) || LIBRARY_ENTRY.test(e.path) || e.path.toLowerCase() === DESCRIPTOR) continue;
        if (Date.now() > budget.deadline) {
          cut = true;
          timedOut = true;
          break;
        }
        if (e.usize > room) {
          oversize = true;
          continue;
        }
        const buf = zip.read(e, { maxBytes: room });
        if (!buf) continue;
        chunks.push(buf.toString('latin1'));
        room -= buf.length;
        budget.bytes -= buf.length;
        scannedEntries++;
      }
    } finally {
      zip.close();
    }
  }
  return { descriptor, unreadJars, cut: cut || oversize, timedOut, scannedEntries, text: chunks.join('\n') };
}

function bundleReadOf(read, plugin) {
  if (!read.scannedEntries) return read.cut || read.timedOut ? 'skipped' : read.unreadJars === plugin.jars.length ? 'unread' : 'none';
  return read.cut || read.timedOut || read.unreadJars || plugin.jarsTruncated ? 'partial' : 'complete';
}

export function readJetbrainsPlugin(plugin, ide, budget) {
  const metadata = { category: 'ide-extension', store: 'jetbrains', editor: ide.ide, ideVendor: ide.vendor };
  const read = readPluginJars(plugin, budget);
  const d = read.descriptor;
  const facts = read.scannedEntries ? bundleFacts(read.text, { reads: JVM_READ_SIGNALS, can: JVM_CAN_SIGNALS }) : {};
  return {
    type: 'AI_TOOL',
    name: d?.id ?? path.basename(plugin.dir),
    identifier: plugin.dir,
    metadata: {
      ...metadata,
      ...(d
        ? {
            extensionId: d.id,
            version: d.version,
            displayName: d.name,
            publisherDisplayName: d.vendor,
            vendorUrl: d.vendorUrl,
            sinceBuild: d.sinceBuild,
            untilBuild: d.untilBuild,
            pulls: d.depends,
            extensionNamespaces: d.extensionNamespaces,
            contributes: d.contributes,
          }
        : { manifest: read.timedOut ? 'skipped' : 'unread' }),
      ...(plugin.jarsTruncated ? { jarsTruncated: true } : {}),
      ...facts,
      bundleRead: bundleReadOf(read, plugin),
    },
  };
}

export function discoverJetbrainsPlugins(opts = {}) {
  const budget = { bytes: MAX_TOTAL_BUNDLE_BYTES, deadline: Date.now() + (opts.budgetMs ?? EXTENSION_SCAN_BUDGET_MS) };
  const out = [];
  for (const ide of jetbrainsPluginRoots(opts)) {
    for (const plugin of installedJetbrainsPlugins(ide.root)) {
      if (out.length >= MAX_EXTENSIONS) {
        opts.onCap?.({ reason: 'extension-cap', path: ide.root, detail: `more than ${MAX_EXTENSIONS} IDE plugins are installed; the rest were not read` });
        return out;
      }
      out.push(readJetbrainsPlugin(plugin, ide, budget));
    }
  }
  return out;
}
