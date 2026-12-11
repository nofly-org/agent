// GENERATED MIRROR of Dragox.Backend analysis/checks/text/secrets/secret-match.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform read the same text identically.
const PLACEHOLDER_SECRET_RE =
  /(example|xxx+|0000+|1234567890|your[-_ ]?(api[-_ ]?)?(key|token|secret)|your[-_ ](?:[a-z0-9]{1,20}[-_ ]){1,3}(?:key|token|secret|password)|placeholder|redact|<[^>\s]+>|\.\.\.|••+|\*\*\*+|token[-_ ]?here|change[-_ ]?me|replace[-_ ]?me|dummy|sample|test[-_ ]?(key|token)|(?<rep>[0-9A-Za-z])\k<rep>{15,})/i;

export function isPlaceholderSecret(sample        )          {
  return PLACEHOLDER_SECRET_RE.test(sample);
}

export function redact(s        )         {
  const t = s.trim();
  if (t.length <= 8) return t[0] + '•••';
  return `${t.slice(0, 4)}…${t.slice(-2)}`;
}

export const MAX_SECRET_CANDIDATES = 50;
const GLOBAL_SECRET_RES = new Map                ();

export function globalOf(re        )         {
  let g = GLOBAL_SECRET_RES.get(re);
  if (!g) {
    g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
    GLOBAL_SECRET_RES.set(re, g);
  }
  return g;
}
