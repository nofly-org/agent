import fs from 'node:fs';
import path from 'node:path';
import { artifactKindOf, readRegularFile } from '../artifacts/matchers.mjs';
import { localGate } from '../detect/guard-signals.mjs';
import { api } from '../core/api-client.mjs';
import { writeFileAtomic } from '../core/json-file.mjs';
import { loadConfig, resolveSettings } from '../core/config.mjs';
import { EXIT_USAGE } from '../core/exit-codes.mjs';
import { SEV_COLOR, bold, cyan, dim, green, red, yellow } from '../core/terminal.mjs';
import { kindFlag } from '../gate/environment.mjs';
import { maskSecrets } from '../detect/secret-mask.mjs';

export async function cmdFix(flags, positional) {
  const file = positional[0];
  if (!file) {
    console.error(red('✗') + ' Usage: ' + bold('nofly fix <file> [--apply] [--kind mcp|skill|command|subagent|hook|rules] [--json]'));
    process.exit(EXIT_USAGE);
  }
  const cfg = loadConfig();
  const { apiKey, url } = resolveSettings(cfg);
  let target = path.resolve(String(file));
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    const skillMd = path.join(target, 'SKILL.md');
    if (!fs.existsSync(skillMd)) {
      console.error(red('✗') + ` ${file} is a directory with no SKILL.md - point at a file instead.`);
      process.exit(EXIT_USAGE);
    }
    target = skillMd;
  }
  if (!fs.existsSync(target)) {
    console.error(red('✗') + ` File not found: ${file}`);
    process.exit(EXIT_USAGE);
  }
  const result = await fixOneFile(target, { apiKey, url, flags: { ...flags, offlineGuidance: true } });
  if (result === false && fixFailed.has(target)) process.exitCode = apiKey && url ? 1 : EXIT_USAGE;
}

const fixFailed = new Set();

function isSymlink(p) {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

export async function fixOneFile(target, { apiKey, url, flags }) {
  const rel = path.relative(process.cwd(), target).split(path.sep).join('/');
  const say = flags.silent ? () => { } : (line) => console.log(line);
  const fail = (line) => {
    fixFailed.add(target);
    if (!flags.json && !flags.silent) console.error(line);
    return false;
  };
  if (isSymlink(target)) return fail(`  ${red('✗')} ${rel} is a symlink - NoFly will not write a fix through it. Fix the file it points at directly.`);
  const read = readRegularFile(target);
  if (read.skip) return fail(`  ${red('✗')} cannot read ${rel}: ${read.skip}`);
  const { content } = read;
  const kind = kindFlag(flags);

  let res;
  const masked = maskSecrets(content);
  const progress = !flags.json && !flags.quiet && !flags.silent;
  if (!apiKey || !url) {
    res = localAnswer(content, kind, rel, 'AI fixes are generated on the NoFly platform - nofly init --key nfy_live_… adds them.');
  } else try {
    if (progress) process.stdout.write(dim(`  Generating fix for ${rel}… `));
    res = await api(url, apiKey, '/gate/fix', {
      ...(kind ? { kind } : {}),
      path: rel,
      name: rel.split('/').pop(),
      content: masked.text,
    });
    if (progress) console.log('');
  } catch (e) {
    if (progress) console.log('');
    if (!flags.offlineGuidance || (e.status && e.status !== 402)) {
      if (flags.json && !flags.silent) console.log(JSON.stringify({ path: rel, canFix: false, error: e.message }, null, 2));
      return fail(`  ${red('✗')} ${e.message}`);
    }
    res = localAnswer(content, kind, rel, e.status === 402 ? e.message : `Backend unavailable (${e.message}) - no AI fix was generated.`, { serverMissing: true });
  }
  if (!res || typeof res !== 'object') return fail(`  ${red('✗')} the backend answered without a fix for ${rel}`);
  if (masked.masked) {
    if (typeof res.fixedContent === 'string') res = { ...res, fixedContent: masked.restore(res.fixedContent) };
    if (typeof res.diff === 'string') res = { ...res, diff: masked.restore(res.diff) };
  }

  if (flags.json && !flags.silent) console.log(JSON.stringify({ path: rel, ...res }, null, 2));

  if (!res.canFix) {
    if (res.reason === 'local') fixFailed.add(target);
    if (!flags.json && !flags.silent) {
      if (res.reason === 'clean') console.log(`  ${green('✓')} ${dim(rel + ' - nothing to fix.')}`);
      else if (res.reason === 'ai-disabled' || res.reason === 'local') {
        console.log(`  ${yellow('⚠')} ${res.message}`);
        for (const g of res.guidance || []) {
          console.log(`     ${SEV_COLOR[g.severity](String(g.severity).padEnd(8))} ${g.title}`);
          if (g.remediationText) console.log(`     ${dim('fix: ' + g.remediationText)}`);
        }
        console.log('');
      } else console.log(`  ${yellow('⚠')} ${dim(rel + ' - ')}${res.message || 'no fix produced.'}`);
    }
    return false;
  }

  if (!flags.json && !flags.silent) {
    printDiff(res.diff);
    if (res.explanation) console.log(`  ${dim(res.explanation)}`);
    const conf = res.confidence != null ? `  ${dim('confidence ' + Math.round(res.confidence * 100) + '%')}` : '';
    if (conf) console.log(conf);
    console.log('');
  }

  const apply = flags.apply || flags.write || flags.yes;
  if (!apply) {
    if (!flags.json) say(`  ${dim('Preview only - re-run with')} ${bold('--apply')} ${dim('to write this fix to ' + rel + '.')}\n`);
    return true;
  }
  if (typeof res.fixedContent !== 'string') return fail(`  ${red('✗')} the backend sent no fixed content for ${rel} - nothing was written`);
  const refusal = fixRefusal(content, res.fixedContent, { kind: kind ?? artifactKindOf(rel) ?? 'auto', path: rel });
  if (refusal) return fail(`  ${red('✗')} the fix for ${rel} was not written: ${refusal}`);
  try {
    writeFileAtomic(target, res.fixedContent);
    if (!flags.json && !flags.quiet) {
      say(`  ${green('✓ Applied')} ${dim('→ ' + rel + '  (' + (res.findingCount || (res.findings || []).length) + ' finding(s) addressed)')}\n`);
    }
    return true;
  } catch (e) {
    return fail(`  ${red('✗')} could not write ${rel}: ${e.message}`);
  }
}

function localAnswer(content, kind, rel, why, { serverMissing = false } = {}) {
  const local = localGate(content, { kind: kind ?? artifactKindOf(rel) ?? 'auto', path: rel });
  const guidance = (local.findings || [])
    .filter((f) => f.severity !== 'INFO')
    .map((f) => ({ severity: f.severity, title: f.title, remediationText: f.remediationText ?? null }));
  if (!guidance.length && !serverMissing) return { canFix: false, reason: 'clean' };
  return { canFix: false, reason: 'local', message: `${why} ${guidance.length ? 'On-machine guidance:' : 'Nothing is flagged on-machine.'}`, guidance };
}

const RANK = { ALLOW: 0, FLAG: 1, BLOCK: 2 };
const SERIOUS = new Set(['HIGH', 'CRITICAL']);

export function fixRefusal(before, after, { kind, path: rel } = {}) {
  if (!after.trim() && before.trim()) return 'it would empty the file';
  const was = localGate(before, { kind, path: rel });
  const now = localGate(after, { kind, path: rel });
  if ((RANK[now.verdict] ?? 0) > (RANK[was.verdict] ?? 0)) return `it would make the file worse (${was.verdict} → ${now.verdict})`;
  const known = new Set((was.findings ?? []).map((f) => f.title));
  const added = (now.findings ?? []).find((f) => SERIOUS.has(f.severity) && !known.has(f.title));
  return added ? `it would add a new problem: ${added.title}` : null;
}

export function fixDidFail(target) {
  return fixFailed.has(target);
}

function printDiff(diff) {
  if (!diff) return;
  for (const line of String(diff).split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) console.log('  ' + green(line));
    else if (line.startsWith('-') && !line.startsWith('---')) console.log('  ' + red(line));
    else if (line.startsWith('@@')) console.log('  ' + cyan(line));
    else console.log('  ' + dim(line));
  }
}
