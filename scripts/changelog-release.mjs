import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const semver = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export function releaseChangelog(changelog, version, date) {
  if (!semver.test(version) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Expected a package version and a YYYY-MM-DD release date');
  }

  const heading = /^## \[Unreleased\][ \t]*(\r?\n|$)/m.exec(changelog);
  if (!heading) throw new Error('CHANGELOG.md is missing its [Unreleased] heading');

  const start = heading.index + heading[0].length;
  const remainder = changelog.slice(start);
  const nextHeading = /^## /m.exec(remainder);
  const end = nextHeading ? nextHeading.index : remainder.length;
  const notes = remainder.slice(0, end)
    .replace(/^(?:[ \t]*\r?\n)+/, '')
    .replace(/(?:\r?\n[ \t]*)+$/, '');
  if (!notes.trim()) return changelog;

  const headings = [...changelog.matchAll(/^## \[([^\]]+)\]/gm)];
  if (headings.some((match) => match[1] === version)) {
    throw new Error(`CHANGELOG.md already has a heading for ${version}`);
  }

  const eol = heading[1] || '\n';
  const previous = remainder.slice(end);
  return changelog.slice(0, start) + eol + `## [${version}] - ${date}` + eol + eol +
    notes + eol + (previous ? eol + previous : '');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const packageFile = new URL('../package.json', import.meta.url);
  const changelogFile = new URL('../CHANGELOG.md', import.meta.url);
  const { version } = JSON.parse(readFileSync(packageFile, 'utf8'));
  const original = readFileSync(changelogFile, 'utf8');
  const updated = releaseChangelog(original, version, new Date().toISOString().slice(0, 10));
  if (updated !== original) writeFileSync(changelogFile, updated);
}
