export const MARK_CONCEALED = 2;

export function codeMask(text) {
  const n = text.length;
  const mask = new Uint8Array(n);
  const REGEX_START = new Set(['=', '(', ',', '[', '{', ';', ':', '!', '&', '|', '?', '+', '*', '~', '%', '^', '<', '>', 'return', 'typeof']);
  let state = 0;
  let prevSig = '';
  let inClass = false;
  let i = 0;
  while (i < n) {
    const c = text[i], c2 = text[i + 1];
    if (state === 0) {

      if (text.startsWith('```', i) || text.startsWith('~~~', i)) {
        const fence = text.slice(i, i + 3);
        const nl = text.indexOf('\n', i);
        let end = n;
        if (nl !== -1) {
          const closeRe = new RegExp('\\n[ \\t]*' + fence.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
          const cm = text.slice(nl).match(closeRe);
          end = cm && cm.index != null ? nl + cm.index + cm[0].length : n;
        }
        for (let k = i; k < end; k++) mask[k] = 1;
        prevSig = ''; i = end; continue;
      }
      if (c === "'") { state = 1; mask[i++] = 1; continue; }
      if (c === '"') { state = 2; mask[i++] = 1; continue; }
      if (c === '`') { state = 3; mask[i++] = 1; continue; }
      if (c === '/' && c2 === '/' && text[i - 1] !== ':') { state = 4; mask[i++] = 1; continue; }
      if (c === '#' && (i === 0 || /\s/.test(text[i - 1]))) { state = 4; mask[i++] = 1; continue; }
      if (c === '/' && c2 === '*') { state = 5; mask[i++] = 1; continue; }
      if (c === '<' && text.startsWith('<!--', i)) { state = 6; mask[i++] = MARK_CONCEALED; continue; }
      if (c === '/' && REGEX_START.has(prevSig)) { state = 7; inClass = false; mask[i++] = 1; continue; }
      if (!/\s/.test(c)) prevSig = c;
      i++;
      continue;
    }
    mask[i] = state === 6 ? MARK_CONCEALED : 1;
    if (state === 1) { if (c === '\\') { if (i + 1 < n) mask[++i] = 1; i++; continue; } if (c === "'") { state = 0; prevSig = "'"; } i++; continue; }
    if (state === 2) { if (c === '\\') { if (i + 1 < n) mask[++i] = 1; i++; continue; } if (c === '"') { state = 0; prevSig = '"'; } i++; continue; }
    if (state === 3) { if (c === '\\') { if (i + 1 < n) mask[++i] = 1; i++; continue; } if (c === '`') { state = 0; prevSig = '`'; } i++; continue; }
    if (state === 4) { if (c === '\n') state = 0; i++; continue; }
    if (state === 5) { if (c === '*' && c2 === '/') { mask[i + 1] = 1; i += 2; state = 0; } else i++; continue; }
    if (state === 6) { if (text.startsWith('-->', i)) { mask[i + 1] = MARK_CONCEALED; mask[i + 2] = MARK_CONCEALED; i += 3; state = 0; } else i++; continue; }
    if (state === 7) {
      if (c === '\\') { if (i + 1 < n) mask[++i] = 1; i++; continue; }
      if (c === '\n') { state = 0; }
      else if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) { state = 0; prevSig = '/'; }
      i++;
      continue;
    }
  }
  return mask;
}
