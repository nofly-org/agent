import { pathToFileURL } from 'node:url';
import { VERSION } from '../core/version.mjs';
import { writeFileAtomic } from '../core/json-file.mjs';
import { findingPath, locationBase, relativeToBase } from './locations.mjs';

const SARIF_LEVEL = { CRITICAL: 'error', HIGH: 'error', MEDIUM: 'warning', LOW: 'note', INFO: 'note' };

const SARIF_SEC = { CRITICAL: '9.0', HIGH: '7.5', MEDIUM: '5.0', LOW: '3.0', INFO: '1.0' };

function sarifRuleId(f) {
  return f.ruleId || 'nofly.' + String(f.title || 'finding').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
}

function artifactLocation(r, f, base) {
  const abs = findingPath(r, f);
  const rel = relativeToBase(abs, base);
  return rel === null ? { uri: pathToFileURL(abs).href } : { uri: rel.split('/').map(encodeURIComponent).join('/'), uriBaseId: 'SRCROOT' };
}

export function toSarif(results, { base = locationBase() } = {}) {
  const rules = new Map();
  const sarifResults = [];
  for (const r of results) {
    for (const f of r.findings || []) {
      const id = sarifRuleId(f);
      if (!rules.has(id)) rules.set(id, { id, name: id, shortDescription: { text: String(f.title || id).slice(0, 200) }, ...(f.cwe ? { properties: { cwe: f.cwe, tags: ['security', f.cwe] } } : { properties: { tags: ['security'] } }) });
      sarifResults.push({
        ruleId: id,
        level: SARIF_LEVEL[f.severity] || 'warning',
        message: { text: `${f.title || id}${f.rule ? ` (company rule: ${f.rule})` : ''}${f.remediationText ? ` - ${f.remediationText}` : ''}` },
        locations: [{ physicalLocation: { artifactLocation: artifactLocation(r, f, base), ...(f.line ? { region: { startLine: f.line } } : {}) } }],
        properties: { severity: f.severity, 'security-severity': SARIF_SEC[f.severity] || '5.0', ...(f.cwe ? { cwe: f.cwe } : {}), ...(f.rule ? { rule: f.rule } : {}) },
      });
    }
  }
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [{
      tool: { driver: { name: 'NoFly', informationUri: 'https://www.npmjs.com/package/@nofly/agent', version: VERSION, rules: [...rules.values()] } },
      originalUriBaseIds: { SRCROOT: { uri: pathToFileURL(base.endsWith('/') ? base : `${base}/`).href } },
      results: sarifResults,
    }],
  };
}

// writeSarifFile writes the SARIF document for results to file, returning
// false (after reporting the failure) when the file cannot be written.
export function writeSarifFile(file, results) {
  try {
    writeFileAtomic(file, JSON.stringify(toSarif(results), null, 2) + '\n');
    return true;
  } catch (error) {
    console.error(`  ✗ could not write SARIF to ${file}: ${error.message}`);
    return false;
  }
}
