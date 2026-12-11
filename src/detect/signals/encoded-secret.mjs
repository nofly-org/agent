// GENERATED MIRROR of Dragox.Backend analysis/checks/text/secrets/encoded-secret.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform read the same text identically.
import { ALL_SECRET_PATTERNS, GENERIC_SECRET_LABELS, isPublicByDesign } from './secret-scanner.mjs';
                                                 
import { globalOf, isPlaceholderSecret, MAX_SECRET_CANDIDATES, redact } from './secret-match.mjs';

                                
                     
                       
                
                 
                
              
 

const BASIC_CREDENTIAL_RE = /^([^\s:]{1,64}):(\S(?:[^\r\n]{2,126}\S))$/;
const EXAMPLE_BASIC_RE = /^(?:aladdin:open sesame|(?:user(?:name)?|admin|test|demo|guest|foo|root|client|my[-_]?user):(?:pass(?:word|wd)?|secret|admin|test|demo|guest|bar|root|changeme|12345\d*|my[-_]?pass(?:word)?))$/i;

function basicCredential(decoded        )          {
  const m = BASIC_CREDENTIAL_RE.exec(decoded);
  if (!m || EXAMPLE_BASIC_RE.test(decoded) || isPlaceholderSecret(decoded)) return false;
  return m[2].length >= 6;
}

export function encodedSecret(r            , reported          )                       {
  if (r.basicAuth && basicCredential(r.decoded)) {
    const [start, end] = r.spanOf(0, r.decoded.length);
    reported.push(r.decoded);
    return { category: 'secret', severity: 'CRITICAL', label: `HTTP Basic credentials (${r.how})`, sample: redact(r.decoded), start, end };
  }
  for (const { name, re } of ALL_SECRET_PATTERNS) {
    if (r.how === 'reversed' && GENERIC_SECRET_LABELS.has(name)) continue;
    if (!re.test(r.decoded)) continue;
    re.lastIndex = 0;
    let taken = 0;
    for (const m of r.decoded.matchAll(globalOf(re))) {
      if (++taken > MAX_SECRET_CANDIDATES) break;
      if (!/private key(?! id)/i.test(name) && isPlaceholderSecret(m[0])) continue;
      if (isPublicByDesign(name, m[0])) continue;
      if (reported.some((v) => v.includes(m[0]) || m[0].includes(v))) continue;
      reported.push(m[0]);
      const from = m.index ?? 0;
      const [start, end] = r.spanOf(from, from + m[0].length);
      return { category: 'secret', severity: 'CRITICAL', label: `${name} (${r.how})`, sample: redact(m[0]), start, end };
    }
  }
  return null;
}
