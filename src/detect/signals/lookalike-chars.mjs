// GENERATED MIRROR of Dragox.Backend ../shared/kernel/text/lookalike-chars.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform grade a shell command identically.
import { INVISIBLE_CHARS_RE } from './invisible-chars.mjs';

export const CONFUSABLES                         = {
  а: 'a', в: 'b', е: 'e', к: 'k', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x',
  і: 'i', ј: 'j', ѕ: 's', ԁ: 'd', һ: 'h', ԛ: 'q', ԝ: 'w', ѵ: 'v', м: 'm', н: 'n',
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C',
  Т: 'T', У: 'Y', Х: 'X', І: 'I', Ј: 'J', Ѕ: 'S',
  ɑ: 'a', ɡ: 'g', ɩ: 'i', ⅼ: 'l', ⅾ: 'd', ⅽ: 'c',
  α: 'a', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x',
  Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O',
  Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X',
};

export const CONFUSABLE_RE = new RegExp(`[${Object.keys(CONFUSABLES).join('')}]`, 'gu');
export const FORMAT_CHARS_RE = /[­͏឴឵‍\u{1D173}-\u{1D17A}]/gu;
export const LOOKALIKE_SCRIPT_RE = /[Ͱ-ϿЀ-ԯ]/u;

const HIDDEN_IN_WORD_RE = new RegExp(`(?<=\\S)(?:${INVISIBLE_CHARS_RE.source}|${FORMAT_CHARS_RE.source})+(?=\\S)`, 'gu');
const HAS_DISGUISE_RE = new RegExp(`${INVISIBLE_CHARS_RE.source}|${FORMAT_CHARS_RE.source}|[${Object.keys(CONFUSABLES).join('')}]`, 'u');
const LETTER_RUN_RE = /[\p{L}\p{M}]+/gu;

export function foldLookalikeWords(text        )         {
  if (!HAS_DISGUISE_RE.test(text)) return text;
  return text.replace(HIDDEN_IN_WORD_RE, '').replace(LETTER_RUN_RE, (word) => {
    let lookalike = false;
    for (const ch of word) {
      if (!LOOKALIKE_SCRIPT_RE.test(ch)) continue;
      if (!CONFUSABLES[ch]) return word;
      lookalike = true;
    }
    return lookalike ? word.replace(CONFUSABLE_RE, (ch) => CONFUSABLES[ch] ?? ch) : word;
  });
}
