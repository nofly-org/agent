// GENERATED MIRROR of Dragox.Backend analysis/checks/text/decoded-text.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform read the same text identically.
const TEXTUAL_CHARS_RE = /[\x09\x0a\x0d]|[\p{L}\p{M}\p{N}\p{P}\p{Zs}\p{Sm}\p{Sc}\p{Sk}]|[\u{E0000}-\u{E007F}]|[⠀-⣿]/gu;

export function looksLikeText(decoded        )          {
  if (decoded.includes('\uFFFD')) return false;
  const stripped = decoded.replace(TEXTUAL_CHARS_RE, '');
  return stripped.length < decoded.length * 0.15;
}
