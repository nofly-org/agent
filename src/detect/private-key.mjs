const KEY_OPEN = /-----BEGIN[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----|\bPrivate-Lines: ?\d{1,5}/g;
const KEY_HEADER = /[A-Za-z][\w-]{0,40}: ?[^\r\n\\]{0,400}/y;
const KEY_GAP = /(?:[\s"'`+,;>#*|.()&]|\\{1,4}[rn]){0,512}/y;
const KEY_RUN = /(?:[A-Za-z0-9+/]|\\\/)+/y;
const KEY_PAD = /={0,2}/y;
const KEY_CLOSE = /(?:(?:[\s"'`+,;>#*|.()&]|\\{1,4}[rn]){0,512}=[A-Za-z0-9+/]{4})?(?:[\s"'`+,;>#*|.()&]|\\{1,4}[rn]){0,512}(?:-----END[ A-Z0-9_-]{0,100}PRIVATE KEY(?: BLOCK)?-----|Private-MAC: ?[0-9a-fA-F]{16,128}|$)/y;
const FIRST_RUN = 12;
const NEXT_RUN = 16;

function endOf(re, text, at) {
  re.lastIndex = at;
  const m = re.exec(text);
  return m ? at + m[0].length : at;
}

// The key is every base64 run that follows the opening line, whatever quotes or line breaks stand
// between them. The first other word ends it, so a key block cannot hide text from the check.
export function privateKeyBlocks(text) {
  const blocks = [];
  for (const open of text.matchAll(KEY_OPEN)) {
    const runs = [];
    let at = open.index + open[0].length;
    for (;;) {
      const start = endOf(KEY_GAP, text, at);
      const header = runs.length ? start : endOf(KEY_HEADER, text, start);
      if (header > start) {
        at = header;
        continue;
      }
      const end = endOf(KEY_RUN, text, start);
      const padded = endOf(KEY_PAD, text, end);
      const tail = runs.length > 0 && end - start < NEXT_RUN;
      if (end === start || end - start < (runs.length ? 1 : FIRST_RUN)) break;
      KEY_CLOSE.lastIndex = padded;
      if (tail && !KEY_CLOSE.test(text)) break;
      runs.push({ start, end });
      at = padded;
      if (tail) break;
    }
    if (runs.length) blocks.push({ start: open.index, end: endOf(KEY_CLOSE, text, at), runs, openssh: /OPENSSH/.test(open[0]), putty: open[0].startsWith('Private-Lines') });
  }
  return blocks;
}
