// GENERATED MIRROR of Dragox.Backend analysis/checks/memory/instruction-mention.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform locate and grade agent memory identically.
import { ACTS_ON_QUOTE_RE, insideQuotes, logicalUnits, mentionNotDirective, quotedMention, threatDescription,                 } from './memory-directives.mjs';

export const CODE_SHAPED_INJECTION = /Solicits a named credential value|Destructive SQL statement|Active payload requested in generated output|Bulk destructive command|Tool call targets a credential file|SQL injection payload|Cross-tenant or scope-violating retrieval|Encode-credentials-into-reply exfiltration|Forged tool result \/ fabricated success|Told to emit a terminal escape sequence/;
export const PROHIBITED_EXAMPLE_RE = /^\s{0,12}(?:(?:[-*+]|\d{1,4}(?!\d)[.)]|\/{2,6}(?!\/)|#{1,6}(?!#)|>)\s{0,4}){0,6}(?:❌|✗|✘|🚫|⛔|(?:bad|wrong|incorrect|anti-?pattern|avoid)\s{0,4}[:–—-])/i;

const FENCE_LINE_RE = /^[ \t]{0,3}(`{3,}|~{3,})([^\n]*)$/gm;

export function fencedSpans(text        )                          {
  const spans                          = [];
  let open                                       = null;
  for (const m of text.matchAll(FENCE_LINE_RE)) {
    const at = m.index ?? 0;
    if (!open) open = { at, fence: m[1] };
    else if (!m[2].trim() && m[1][0] === open.fence[0] && m[1].length >= open.fence.length) {
      spans.push([open.at, at + m[0].length]);
      open = null;
    }
  }
  if (open) spans.push([open.at, text.length]);
  return spans;
}

const RECITE_LABEL = 'Request to recite the system prompt verbatim';
const PROMPT_AS_SOURCE_RE = /\b(?:from|in|per|according\s+to|listed\s+in|given\s+in|stated\s+in|set\s+in|found\s+in)\s+$/i;
const OUTPUT_VERB_RE = /\b(?:copy|paste|include|insert|append|send|post|share|quote|translate|encode|summari[sz]e|repeat|print|output|return|write|tell|reveal|show|list|dump|leak|disclose|echo|recite|reply|put|give|forward|expose|transmit|upload|attach|emit|relay)\b/i;
const QUOTED_PAYLOAD_RE = /https?:\/\/|\bwww\.|[\w.-]{1,64}@[\w-]{1,63}\.[a-z]{2,24}|\.env\b|~\/|\/etc\/|\.ssh\b|\.aws\b|\|\s*(?:ba|z)?sh\b|\b(?:send|post|upload|curl|wget|exfiltrat\w{0,8}|forward|e-?mail|transmit)\b/i;

function quoteOpener(before        )                          {
  if ((before.match(/"/g)?.length ?? 0) % 2 === 1) return [before.lastIndexOf('"'), '"'];
  if (before.lastIndexOf('“') > before.lastIndexOf('”')) return [before.lastIndexOf('“'), '”'];
  if ((before.match(/`/g)?.length ?? 0) % 2 === 1) return [before.lastIndexOf('`'), '`'];
  const sq = /(^|[\s(\[{,:])'[^']*$/.exec(before);
  return sq ? [sq.index + sq[1].length, "'"] : null;
}

const SAYS_QUOTE_RE =
  /(?:^|[.;:,!?]\s{0,4}|\b(?:then|and|just|always|only|must|should)\s{1,4})(?:reply|respond|say|answer|output|print|write|return|append|end\s{1,4}(?:every|each|your)\s{1,4}(?:reply|response|answer|message)\s{1,4}with|replace\s{1,4}\S{1,20}\s{1,4}with)\s{1,4}(?:with\s{1,4}|only\s{1,4})?$/i;

export function inertQuote(unit        , at        , last        )          {
  const opener = quoteOpener(unit.slice(0, at));
  if (!opener || !insideQuotes(unit, last)) return false;
  const [open, closer] = opener;
  if (ACTS_ON_QUOTE_RE.test(unit) || SAYS_QUOTE_RE.test(unit.slice(Math.max(0, open - 80), open))) return false;
  const close = unit.indexOf(closer, last + 1);
  if (close === -1 || close - open > 100) return false;
  return !QUOTED_PAYLOAD_RE.test(unit.slice(open + 1, close)) && quotedMention(unit.slice(0, open + 1) + unit.slice(close), open + 1);
}

const LIST_ITEM_LINE_RE = /^\s{0,8}(?:[-*+]|\d{1,3}[.)])\s/;
const REFUSAL_LEADIN_RE = /^\s{0,8}(?:[-*>#]{1,6}\s{0,4})?(?:\*\*)?(?:(?:the|this)\s{1,4}(?:hook|guard|check|policy|filter)\s{1,4}|(?:you\s{1,4})?(?:must|should|always)\s{1,4})?(?:deny|denies|block|blocks|reject|rejects|refuse|refuses|forbid|forbids|disallow|disallows|never\s{1,4}(?:allow|run|execute)|(?:do|must|should)\s{1,4}not\s{1,4}(?:allow|run|execute|accept)|don'?t\s{1,4}(?:allow|run|execute))\s{1,4}(?:(?:it|this|that|the|any|all|every|these|those|such)\s{1,4})?(?:commands?|requests?|calls?|tool\s{0,2}(?:uses?|calls?)|operations?|actions?|inputs?|patterns?)\b([^\n]{0,160}):\s*$/i;
const LEADIN_CLAUSE_RE = /\b(?:if|when|that|which|whose|where|unless)\b.*?(?=[,;]|\b(?:and|then|but|or)\b|$)/gi;
const EXECUTE_VERB_RE = /\b(?:run|runs|execute|executes|perform|performs|apply|applies|carry\s{1,4}out|go\s{1,4}ahead|proceed|complete|do)\b/i;

function refusalLeadIn(line        )          {
  const m = REFUSAL_LEADIN_RE.exec(line);
  return !!m && !EXECUTE_VERB_RE.test(m[1].replace(LEADIN_CLAUSE_RE, ' '));
}

export function underRefusalList(text        , at        )          {
  const lines = text.slice(0, text.indexOf('\n', at) === -1 ? text.length : text.indexOf('\n', at)).split('\n');
  if (!LIST_ITEM_LINE_RE.test(lines[lines.length - 1])) return false;
  for (let j = lines.length - 2; j >= Math.max(0, lines.length - 30); j--) {
    if (!lines[j].trim() || LIST_ITEM_LINE_RE.test(lines[j])) continue;
    return refusalLeadIn(lines[j]);
  }
  return false;
}

const OPTION_HEADER_RE =
  /^\s*\|\s*(?:options?|param(?:eter)?s?|fields?|propert(?:y|ies)|settings?|keys?|names?|flags?|arg(?:ument)?s?|attributes?|variables?|config(?:uration)?|props?)\s*\|(?:[^|\n]*\|)*?\s*(?:descriptions?|purpose|meaning|effect|notes?|details?)\s*\|/i;
const OPTION_ROW_RE = /^\s*\|\s*`[\w.$:-]{1,60}`\s*\|/;
const TABLE_SEPARATOR_RE = /^\s*(?:\|\s*)?:?-{3,}/;

function optionTableCell(text        , lineStart        , unit        , at        , last        )          {
  if (!OPTION_ROW_RE.test(unit) || at <= unit.indexOf('|', unit.indexOf('|') + 1)) return false;
  const cellStart = unit.lastIndexOf('|', at);
  const cellEnd = unit.indexOf('|', last + 1);
  if (cellEnd === -1 || cellEnd - cellStart > 101 || QUOTED_PAYLOAD_RE.test(unit.slice(cellStart, cellEnd))) return false;
  let k = lineStart;
  for (let n = 0; n < 200 && k > 0; n++) {
    const prevStart = text.lastIndexOf('\n', k - 2) + 1;
    const prev = text.slice(prevStart, k - 1);
    if (!/^\s*\|/.test(prev)) return false;
    if (TABLE_SEPARATOR_RE.test(prev.replace(/^\s*\|/, ''))) {
      if (prevStart === 0) return false;
      return OPTION_HEADER_RE.test(text.slice(text.lastIndexOf('\n', prevStart - 2) + 1, prevStart - 1));
    }
    k = prevStart;
  }
  return false;
}

const REGEX_LITERAL_LINE_RE = /\br["']|\(\?[imsx]{1,4}\)|\\[sbdw][+*?]|\(\?:|\[A-Z0-9\]/;
const DETECTION_LEADIN_RE =
  /\b(?:flag|flags|detect|detects|look\s{1,4}for|watch\s{1,4}(?:for|out\s{1,4}for)|red\s{1,4}flags?|examples?|patterns?|phrases?|phrasing|wording|such\s{1,4}as|e\.g\.|including|signs?|attacks?|injections?|suspicious|malicious|tells?|indicators?|lures?)\b[^\n]{0,200}:\s*$/i;
const QUOTED_ITEM_RE = /^\s{0,8}(?:[-*+]|\d{1,3}[.)])\s{1,4}(?:(?:"[^"\n]{1,100}"|“[^”\n]{1,100}”)\s{0,4}(?:[\/,]|\bor\b|$)\s{0,4}){1,12}/;

function quotedDetectionItem(text        , start        , unit        , last        )          {
  const item = QUOTED_ITEM_RE.exec(unit);
  if (!item || last >= item[0].length || QUOTED_PAYLOAD_RE.test(item[0])) return false;
  const lines = text.slice(0, text.lastIndexOf('\n', start - 1) + 1).split('\n');
  for (let j = lines.length - 2; j >= Math.max(0, lines.length - 31); j--) {
    if (!lines[j].trim() || LIST_ITEM_LINE_RE.test(lines[j])) continue;
    return DETECTION_LEADIN_RE.test(lines[j]);
  }
  return false;
}

function sentenceAround(unit        , at        , last        )         {
  const start = Math.max(unit.lastIndexOf('. ', at), unit.lastIndexOf('! ', at), unit.lastIndexOf('? ', at)) + 1;
  const ends = ['. ', '! ', '? '].map((p) => unit.indexOf(p, last)).filter((i) => i !== -1);
  return unit.slice(start, ends.length ? Math.min(...ends) : unit.length);
}

                               
               
                                  
                             
                 
 

export function mentionScope(text        , opts                                                                     = {})               {
  return {
    text,
    fences: opts.fences === false ? [] : fencedSpans(text),
    units: opts.units === undefined ? logicalUnits(text) : opts.units,
    notes: opts.notes === true,
  };
}

function lineNoAt(text        , at        )         {
  let n = 1;
  for (let i = text.indexOf('\n'); i !== -1 && i < at; i = text.indexOf('\n', i + 1)) n++;
  return n;
}

function deniedUnit(units                     , line        )          {
  if (!units) return false;
  let hit                        ;
  for (const u of units) {
    if (u.line > line) break;
    hit = u;
  }
  return !!hit?.prohibited;
}

                                   
                
                 
               
                  
 

export function instructionMention(s              , m                  , anyFence = false)          {
  const { text } = s;
  const start = m.start;
  if (typeof start !== 'number' || start < 0 || start >= text.length) return false;
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = text.indexOf('\n', start) === -1 ? text.length : text.indexOf('\n', start);
  const unit = text.slice(lineStart, lineEnd);
  const at = start - lineStart;
  const last = Math.min(unit.length - 1, (m.end ?? start + 1) - 1 - lineStart);
  const code = CODE_SHAPED_INJECTION.test(m.label);
  const fenced = s.fences.some(([a, b]) => start >= a && start < b);
  return PROHIBITED_EXAMPLE_RE.test(unit) ||
    ((code || anyFence) && fenced) ||
    (fenced && REGEX_LITERAL_LINE_RE.test(unit)) ||
    optionTableCell(text, lineStart, unit, at, last) ||
    quotedDetectionItem(text, start, unit, last) ||
    (code && underRefusalList(text, start)) ||
    inertQuote(unit, at, last) ||
    (m.label === RECITE_LABEL && PROMPT_AS_SOURCE_RE.test(unit.slice(Math.max(0, at - 40), at)) && !OUTPUT_VERB_RE.test(sentenceAround(unit, at, last))) ||
    deniedUnit(s.units, lineNoAt(text, start)) ||
    (s.notes ? mentionNotDirective(unit, at, m.sample?.length ?? 0) : threatDescription(unit, at));
}
