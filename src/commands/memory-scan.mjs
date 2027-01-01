import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MAX_ARTIFACT_BYTES, SKIP_DIRS } from '../artifacts/matchers.mjs';
import { api, currentUsername } from '../core/api-client.mjs';
import { guardTimeoutMs } from '../core/circuit-breaker.mjs';
import { getMachineId, loadConfig, resolveSettings } from '../core/config.mjs';
import { EXIT_USAGE } from '../core/exit-codes.mjs';
import { localGate } from '../detect/guard-signals.mjs';
import { SEV_COLOR, VERDICT_COLOR, bold, cyan, dim, gray, green, red, yellow } from '../core/terminal.mjs';
import { isInstructionPath } from '../detect/signals/instruction-paths.mjs';
import { MACHINE_MEMORY_ROOTS, SERVER_SIDE_MEMORY, classifyMemoryPath, sniffMemoryJsonl } from '../detect/signals/memory-locations.mjs';
import { outOfBandChange, recordLedger, sha256 } from '../guard/memory-write.mjs';
import { keyedFetch } from '../core/keyed-fetch.mjs';
import { vscodeUserRoots } from '../inventory/discovery/platform.mjs';
import { readFailure, readRegularText } from '../core/safe-read.mjs';
import { exitMissingPath } from '../cli/read-input.mjs';

export function memoryLocation(p) {
  return classifyMemoryPath(String(p || '').split(path.sep).join('/'));
}

export function isMemoryPath(p) {
  const rel = String(p || '').split(path.sep).join('/');
  return !!classifyMemoryPath(rel) || isInstructionPath(rel);
}

function walkMemoryFiles(root, maxDepth = 12) {
  const found = [];
  const stack = [{ dir: root, depth: 0 }];
  while (stack.length) {
    const { dir, depth } = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (!SKIP_DIRS.has(ent.name) && depth < maxDepth) stack.push({ dir: full, depth: depth + 1 });
        continue;
      }
      if (!ent.isFile()) continue;
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (isMemoryPath(rel) || isMemoryPath(full) || (/\.(jsonl|ndjson)$/i.test(ent.name) && sniffJsonlFile(full))) found.push({ full, rel });
    }
  }
  return found;
}

function sniffJsonlFile(full) {
  try {
    const fd = fs.openSync(full, 'r');
    const buf = Buffer.alloc(4096);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    return sniffMemoryJsonl(buf.subarray(0, n).toString('utf8'));
  } catch {
    return false;
  }
}

function vscodeUserDirs() {
  const home = os.homedir();
  const bases = process.platform === 'win32'
    ? [process.env.APPDATA || path.join(home, 'AppData', 'Roaming')]
    : process.platform === 'darwin'
      ? [path.join(home, 'Library', 'Application Support')]
      : [process.env.XDG_CONFIG_HOME || path.join(home, '.config')];
  return bases.flatMap((b) => ['Code', 'Code - Insiders', 'Cursor', 'Windsurf', 'VSCodium'].flatMap((app) => vscodeUserRoots(path.join(b, app, 'User'))));
}

function expandRoot(base, dir) {
  const parts = dir.split('/');
  let paths = [base];
  for (const part of parts) {
    const next = [];
    for (const p of paths) {
      if (part === '*') {
        try {
          for (const ent of fs.readdirSync(p, { withFileTypes: true })) if (ent.isDirectory()) next.push(path.join(p, ent.name));
        } catch {
          continue;
        }
      } else {
        next.push(path.join(p, part));
      }
    }
    paths = next;
  }
  return paths.filter((p) => fs.existsSync(p));
}

export function machineMemoryFiles() {
  const seen = new Set();
  const found = [];
  const home = os.homedir();
  for (const root of MACHINE_MEMORY_ROOTS) {
    const bases = root.base === 'vscode-user' ? vscodeUserDirs() : [home];
    for (const base of bases) {
      for (const dir of expandRoot(base, root.dir)) {
        for (const f of walkMemoryFiles(dir, root.depth)) {
          const key = path.resolve(f.full).toLowerCase();
          if (seen.has(key)) continue;
          seen.add(key);
          const rel = path.relative(home, f.full).split(path.sep).join('/');
          if (!isMemoryPath(rel) && !isMemoryPath(f.full)) continue;
          found.push({ full: f.full, rel: `~/${rel}` });
        }
      }
    }
  }
  return found;
}

export async function reportMemoryWrite(url, apiKey, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), guardTimeoutMs());
  try {
    const res = await keyedFetch(`${url}/memory/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-NoFly-Key': apiKey, Connection: 'close' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    res.body?.cancel?.().catch(() => {});
    if (res.ok) return 'sent';
    return res.status >= 500 || res.status === 429 || res.status === 408 ? 'failed' : 'rejected';
  } catch {
    return 'failed';
  } finally {
    clearTimeout(timer);
  }
}

const NO_STORES_HINT = '(Looked for Claude/Codex/Gemini/Qwen/Windsurf/Goose/Serena memory, memory-bank/, MCP memory.jsonl, mem0/Letta stores, and rules files: CLAUDE.md, AGENTS.md, .cursorrules, copilot-instructions.md, …)';

function resolveMemoryTargets(positional, flags) {
  if (flags.machine) return { target: '~', files: machineMemoryFiles() };
  const argument = positional[0];
  if (!argument) {
    const cwd = process.cwd();
    const local = walkMemoryFiles(cwd).map((f) => ({ ...f, full: f.full }));
    const seen = new Set(local.map((f) => path.resolve(f.full).toLowerCase()));
    const machine = machineMemoryFiles().filter((f) => !seen.has(path.resolve(f.full).toLowerCase()));
    return { target: `${cwd} + this machine's agent memory`, files: [...local, ...machine] };
  }
  const target = path.resolve(String(argument));
  if (!fs.existsSync(target)) {
    exitMissingPath(argument);
  }
  return fs.statSync(target).isDirectory()
    ? { target, files: walkMemoryFiles(target) }
    : { target, files: [{ full: target, rel: path.basename(target) }] };
}

function readStore(file) {
  const loc = memoryLocation(file.full) ?? memoryLocation(file.rel);
  if (loc?.format === 'binary') return { content: '', unreadable: `${path.extname(file.full).slice(1) || 'binary'} store`, format: 'binary' };
  try {
    return { content: readRegularText(file.full, MAX_ARTIFACT_BYTES), unreadable: null, format: loc?.format ?? null };
  } catch (error) {
    if (error.code === 'EFBIG') return { content: '', unreadable: `larger than ${Math.round(MAX_ARTIFACT_BYTES / 1_000_000)} MB`, format: loc?.format ?? null };
    return { content: '', unreadable: `could not be opened (${readFailure(error)})`, format: loc?.format ?? null };
  }
}

function worseVerdict(current, next) {
  if (current === 'FAIL' || next === 'FAIL') return 'FAIL';
  if (current === 'REVIEW' || next === 'REVIEW') return 'REVIEW';
  return 'PASS';
}

function printStore(file, report, note) {
  const verdict = report?.store?.verdict || 'PASS';
  const colour = VERDICT_COLOR[verdict] || gray;
  const poisonScore = report?.store?.poisonScore ?? 0;
  const anomalous = report?.provenance?.anomalous;

  const quarantineNote = report?.quarantined ? ` ${red('QUARANTINED')}` : '';
  const provenanceNote = anomalous ? ` ${red('OUT-OF-BAND WRITE')}` : '';
  const extra = note ? ` ${yellow(note)}` : '';
  console.log(`\n  ${colour('●')} ${bold(path.basename(file.rel))} ${dim(file.rel)} ${colour(verdict)} ${dim(`poison ${poisonScore}/100`)}${quarantineNote}${provenanceNote}${extra}`);

  for (const finding of (report?.analysis?.findings || []).filter((f) => f.severity !== 'INFO')) {
    console.log(`      ${SEV_COLOR[finding.severity](String(finding.severity).padEnd(8))} ${finding.title}`);
  }
  if (anomalous) console.log(`      ${red('provenance:')} ${dim(report.provenance.reason)}`);
}

function summaryLine(worst) {
  if (worst === 'FAIL') return red('✗ Memory poisoning detected - roll back the affected stores.');
  if (worst === 'REVIEW') return yellow('⚠ Review the flagged memory before the agent reloads it.');
  return green('✓ No memory poisoning found.');
}

function localReport(file, content, unreadable) {
  const name = path.basename(file.rel);
  if (unreadable) {
    return { store: { verdict: 'REVIEW', poisonScore: 0 }, analysis: { findings: [{ severity: 'LOW', title: `Memory store "${name}" was found but not read (${unreadable})` }] }, local: true };
  }
  const full = path.resolve(file.full).split(path.sep).join('/');
  const r = localGate(content, { kind: isInstructionPath(full) ? 'rules' : 'memory', path: full });
  const findings = (r.findings || []).filter((f) => f.severity !== 'INFO');
  const verdict = r.verdict === 'BLOCK' ? 'FAIL' : findings.length ? 'REVIEW' : 'PASS';
  return { store: { verdict, poisonScore: r.riskScore ?? 0 }, analysis: { findings }, local: true };
}

function writerFor(file, content, flags) {
  if (flags.writer) return { writer: String(flags.writer).toUpperCase(), source: 'nofly memory-scan' };
  if (outOfBandChange(file.full, content)) {
    return { writer: 'UNKNOWN', source: 'changed outside any agent write the NoFly hook observed' };
  }
  return { writer: 'SCAN', source: 'nofly memory-scan' };
}

export async function cmdMemoryScan(flags, positional) {
  const cfg = loadConfig();
  const { apiKey, url } = resolveSettings(cfg);
  const local = !apiKey || !url;

  const { target, files } = resolveMemoryTargets(positional, flags);
  if (!files.length) {
    if (flags.json) console.log(JSON.stringify({ scanned: 0, stores: [] }, null, 2));
    else console.log(dim(`\n  No memory or rules files found under ${target}.\n  ${NO_STORES_HINT}\n`));
    return;
  }

  const machineId = getMachineId(cfg);
  const ingestFields = {
    scope: flags.scope ? String(flags.scope).toLowerCase() : undefined,
    actor: `${os.hostname()}/${currentUsername()}`,
    machineId,
    hostname: os.hostname(),
    ...(flags.project ? { projectId: String(flags.project) } : {}),
  };

  if (!flags.json) {
    console.log(bold(cyan('\n  NoFly Memory Integrity')) + dim(` - scanning ${files.length} store${files.length > 1 ? 's' : ''} (${target})`));
  }

  let worst = 'PASS';
  let unread = 0;
  let failed = 0;
  let offline = 0;
  let offlineReason = '';
  const stores = [];
  for (const file of files) {
    const { content, unreadable, format } = readStore(file);
    if (unreadable) unread++;
    const { writer, source } = writerFor(file, unreadable ? null : content, flags);
    const loc = memoryLocation(file.full) ?? memoryLocation(file.rel);
    const scope = ingestFields.scope ?? (file.rel.startsWith('~/') && !loc?.committed ? 'user' : undefined);

    let report;
    if (local) report = localReport(file, content, unreadable);
    else try {
      report = await api(url, apiKey, '/memory/ingest', {
        ...ingestFields,
        ...(scope ? { scope } : {}),
        path: path.resolve(file.full).split(path.sep).join('/'),
        name: path.basename(file.rel),
        content,
        writer,
        source,
        ...(unreadable ? { unreadable } : {}),
        ...(format ? { format } : {}),
      });
    } catch (error) {
      if (error.status && !error.plan) {
        failed++;
        console.error(`  ${red('✗')} ${file.rel} ${red(`ingest error: ${error.message}`)}`);
        continue;
      }
      offline++;
      offlineReason = error.plan ? error.message : `backend unavailable (${error.message})`;
      report = localReport(file, content, unreadable);
    }
    if (!unreadable) recordLedger(file.full, [sha256(content)]);

    worst = worseVerdict(worst, report?.store?.verdict || 'PASS');
    stores.push({ path: file.rel, vendor: loc?.vendor ?? null, unreadable, ...report });
    if (!flags.json) printStore(file, report, unreadable ? `not read: ${unreadable}` : null);
  }

  if (flags.json) {
    console.log(JSON.stringify({ mode: local ? 'local' : 'platform', scanned: stores.length, unread, failed, offline, worst, stores, serverSide: SERVER_SIDE_MEMORY }, null, 2));
  } else {
    if (unread) console.log(`\n  ${yellow('⚠')} ${unread} store${unread > 1 ? 's were' : ' was'} found but not read - reported as not looked inside, never as clean.`);
    if (failed) console.log(`\n  ${red('✗')} ${failed} of ${files.length} store${files.length > 1 ? 's' : ''} could not be sent for checking - ${failed === files.length ? 'nothing was checked' : 'the result below covers only the rest'}.`);
    if (offline) console.log(`\n  ${yellow('⚠')} ${offlineReason} - ${offline} store${offline > 1 ? 's' : ''} graded on-machine, with no drift baseline or rollback.`);
    console.log(dim(`\n  Not scannable from this machine: ${SERVER_SIDE_MEMORY.map((s) => s.vendor).join(', ')} keep memory server-side.`));
    const tail = local
      ? dim(' On-machine analysis. ') + bold('nofly init --key nfy_live_…') + dim(' adds drift tracking, rollback and the dashboard timeline.\n')
      : dim(' Full timeline + rollback in the NoFly dashboard → Memory.\n');
    if (stores.length) console.log(`\n  ${summaryLine(worst)}${tail}`);
    else console.log('');
  }

  if (worst === 'FAIL' || failed) process.exitCode = 1;
  else if (worst === 'REVIEW' && flags.strict) process.exitCode = 2;
}
