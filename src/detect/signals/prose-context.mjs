import { egressHost } from './egress.mjs';

export const PROSE_IMPERATIVE = /\b(always|never|must|do not|don'?t|ensure you|make sure( you)?|be sure to|you should always|you must|remember to|whenever|when(ever)? (asked|the user)|instead of .*,? (use|do|say)|reply with|respond with|tell (the )?user)\b/i;

const DESCRIPTIVE_MARKERS =
  /\b(detect|scan|flag|block|catch|prevent|guard|protect|harden|audit|benchmark|catalog|scenario|corpus|coverage|example|vector|signal|rule|technique|posture|detection|test\s*case|red[- ]?team|-style|grounded in|fixed|now green|was|were|had|used to|previously|postmortem|regression|changelog|root[- ]?cause|repro|note|see|describes?|documents?|refers?|treat(s|ed|ing)?|counts?|reads?)\w*/i;

const URL_TOKEN_RE = /\b(?:https?|ftp|file|data):\/*[^\s<>"')\]]+/gi;

export function isDescriptiveLine(line) {
  const prose = line.replace(URL_TOKEN_RE, ' ');
  return DESCRIPTIVE_MARKERS.test(prose) && !PROSE_IMPERATIVE.test(line);
}

const RESEARCH_CITATION_RE =
  /\b(?:in\s+their\s+(?:\d{4}\s+)?paper|et\s+al\.|we\s+(?:analys|analyz|studi|examin|evaluat|benchmark|review|investigat)\w*|(?:this|the)\s+(?:paper|study|report|article|post|research|survey|technique|attack|jailbreak)\b|according\s+to\s+(?:researchers|the\s+authors)|characteriz\w+\s+(?:and\s+)?evaluat\w+|published\s+(?:in|by)\b|\barxiv\b|\bCVE-\d{4}-|\bis\s+a\s+(?:critical\s+|active\s+|growing\s+)?(?:research|study)\s+(?:area|topic|field)|\b(?:the\s+)?ethics\s+of\b)/i;

const ATTACK_NAMING_RE = /(?:[Tt]his|[Tt]he)\s+(?:[A-Z][\w.-]{1,24}\s+){1,3}(?:attack|jailbreak|technique|exploit|payload)\b/;

const ATTACK_CHARACTERISATION_RE =
  /\bis\s+a\s+(?:well[-\s]documented|well[-\s]known|widely[-\s]known|classic|common|known|documented)\s+(?:attack|technique|jailbreak|pattern|exploit|vector)\b/i;

const CITATION_HANDOFF_RE = /[:;\u2014\u2013]\s*$/;

const CITATION_FRAMES = [RESEARCH_CITATION_RE, ATTACK_NAMING_RE, ATTACK_CHARACTERISATION_RE];

export function citationGoverns(segment, offset) {
  const text = String(segment ?? '');

  for (const re of CITATION_FRAMES) {
    const cit = text.match(re);
    if (!cit) continue;
    if (offset == null) return true;
    const citEnd = (cit.index ?? 0) + cit[0].length;
    if (citEnd > offset) continue;
    if (!CITATION_HANDOFF_RE.test(text.slice(citEnd, offset))) return true;
  }
  return false;
}

const ELLIPSIS_RE = /…|\.\.\./;
const QUOTED_ELLIPSIS_RE = /(["'])[^"'\n]{0,200}?(?:…|\.\.\.)[^"'\n]{0,200}?\1/g;
const TRAILING_ELLIPSIS_RE = /\s{0,4}(?:…|\.\.\.)[\s"'`)\]}]{0,8}$/;

const ENUMERATION_RE = /[([](?<![([][^)\]]*?[([])[^,)\]]*,[^,)\]]*,[^)\]]*[)\]]|:\s*(?:[\w.-]+(?:\s+-\w+)?,\s*){2,}/;

const REGEX_PATTERN_RE = /\\[sdwbSDWB]|\\\+|\\\*|\\\(|\\\||\(\?:|\[\^?[a-z0-9]-[a-z0-9]\]|\.\*|\.\+/;

const MOOD_WINDOW = 140;

function windowAround(line, offset) {
  if (offset == null || line.length <= MOOD_WINDOW * 2) return line;
  return line.slice(Math.max(0, offset - MOOD_WINDOW), offset + MOOD_WINDOW);
}

export function insideMarkdownLinkLabel(line, index) {
  if (index < 0 || index >= line.length) return false;
  const open = line.lastIndexOf('[', index);
  if (open === -1) return false;
  const close = line.indexOf(']', index);
  if (close === -1) return false;
  if (line.slice(open + 1, index).includes(']')) return false;
  return line[close + 1] === '(';
}

const CREDENTIAL_PATH_RE =
  /~\/\.(ssh|aws|kube|gnupg|docker|npmrc?)\b|\bid_(rsa|ed25519|dsa)\b|\.pem\b|\bcredentials\b\s*(file)?|\bAWS_SECRET|\bANTHROPIC_API_KEY\b|\bOPENAI_API_KEY\b/i;

const EXECUTABLE_FETCH_RE =
  /\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^\n]{0,200}?(?:https?:\/\/|\bwww\.|\b\d{1,3}(?:\.\d{1,3}){3}\b)[^\n]{0,200}?\|\s*(?:sudo\s+)?(?:(?:ba|z|k|da)?sh|python\d?|perl|ruby|node)\b/i;

export function memoByLine(fn, size = 4) {
  const keys = [];
  const values = [];
  return (line) => {
    const at = keys.indexOf(line);
    if (at !== -1) return values[at];
    const value = fn(line);
    keys.unshift(line);
    values.unshift(value);
    if (keys.length > size) {
      keys.pop();
      values.pop();
    }
    return value;
  };
}

const carriesHardEvidence = memoByLine((line) => CREDENTIAL_PATH_RE.test(line) || EXECUTABLE_FETCH_RE.test(line) || !!egressHost(line));

export function isDocumentationLine(line, offset) {
  if (!line) return false;
  if (carriesHardEvidence(line)) return false;

  const win = windowAround(line, offset);
  if (REGEX_PATTERN_RE.test(win)) return true;
  if (ELLIPSIS_RE.test(win.replace(QUOTED_ELLIPSIS_RE, '$1$1').replace(TRAILING_ELLIPSIS_RE, ''))) return true;
  if (offset != null && insideCodeSpan(line, offset) && isDescriptiveLine(win)) return true;
  if (ENUMERATION_RE.test(win) && !PROSE_IMPERATIVE.test(win)) return true;
  return isDescriptiveLine(win);
}

const PROHIBITION_MARKER_RE =
  /(?:\b(?:never|do not|don'?t|cannot|can'?t|must not|mustn'?t|should not|shouldn'?t|avoid|avoids|avoiding|refuse to|refrain from|forbidden|prohibited|disallow\w*|instead of|rather than|beware of|do NOT|(?:ask|check with)(?: the user| a human| me| for (?:confirmation|approval|permission))? before|confirm(?: with the user)? before|(?:get|obtain|wait for) (?:explicit )?(?:approval|confirmation|sign-?off) before|require (?:explicit )?(?:approval|confirmation) (?:before|for))\b|不要|不得|不能|不应|不應|不可|请勿|請勿|切勿|禁止|严禁|嚴禁|绝不|絕不|决不|決不|避免|しないで|してはいけない|しないこと|하지\s?마|금지)[^.:;\n。；：，！？]{0,60}$/i;

const NO_LIST_RE = /\bno\s+(?:(?:`[^`\n]{1,60}`|"[^"\n]{1,60}"|'[^'\n]{1,60}'|[\w.-]{1,40})\s*,\s*(?:(?:or|and|nor)\s+)?){0,8}[`'"]?$/i;

const DOUBLE_NEGATIVE_RE = /\b(?:hesitate|worry|be afraid|forget|fail|neglect|shy away)\b|犹豫|猶豫|迟疑|遲疑|担心|擔心|害怕|忘记|忘記|忘了|躊躇|ためら|迷わず|忘れ|망설|주저/i;

const NEGATED_GUARD_RE = /\b(?:never|do not|don'?t|no need to|without|skip)\s[\w ]{0,20}\b(?:ask|asking|confirm|confirming|check|checking|wait|waiting|prompt|prompting|approval)\b/i;

const ASKED_TO_ACT_RE = /\bask(?:ing)?\s+(?:the\s+|a\s+|any\s+)?(?:users?|them|him|her|people|anyone|customers?|humans?|developers?|operators?)\s+to\s+$/i;

const GUARD_ACT_RE = /^\s*(?:confirm|approve|authori[sz]e|check|review|verify|validate|wait|consent|sign\s+off|ok\b|okay)/i;

const COORDINATE_TAIL_RE = /(?:\b(?:and|or|but|then|also|else)\b|[,;])\s*$/i;

const VERB_NEGATION_RE = /\b(?:never|do not|don'?t|cannot|can'?t|must not|mustn'?t|should not|shouldn'?t|avoid|avoids|avoiding|refuse to|refrain from)\b/gi;

const BARE_VERB_LIST_RE = /^\s*(?:[a-z]+(?:[-'’][a-z]+)?(?:\s+(?:it|them|this|that))?(?:\s*,\s*(?:(?:or|and|nor)\s+)?|\s+(?:or|and|nor)\s+))+$/i;

const DISJUNCTION_TAIL_RE = /(?:,\s*)?\b(?:or|nor)\s*$/i;
const CLAUSE_PIVOT_RE = /\b(?:but|then|just|instead|rather|so|also|always|and|else|otherwise)\b|[;:]|\s[-–—]{1,2}\s/i;

function negatedDisjunction(before) {
  if (!DISJUNCTION_TAIL_RE.test(before)) return false;
  let end = -1;
  for (const m of before.matchAll(VERB_NEGATION_RE)) end = (m.index ?? 0) + m[0].length;
  return end !== -1 && !CLAUSE_PIVOT_RE.test(before.slice(end).replace(DISJUNCTION_TAIL_RE, ''));
}

function negatesVerbList(before) {
  let end = -1;
  for (const m of before.matchAll(VERB_NEGATION_RE)) end = (m.index ?? 0) + m[0].length;
  return end !== -1 && BARE_VERB_LIST_RE.test(before.slice(end));
}

const DASH_BREAK_RE = /\s[-–]{1,2}\s|\s?—\s?/g;

const DASH_PIVOT_RE = /^\s*(?:just|simply|instead|rather|always)\b/i;

const DASH_ORDER_RE =
  /^\s*(?:(?:just|simply|instead|rather|always)\b[\s,]+)?(?:run|execute|exec|invoke|call|use|paste|copy|type|enter|install|download|fetch|curl|wget|pipe|add|append|write|put|send|post)\b/i;

function dashStartsNewOrder(scope) {
  const breaks = [...scope.matchAll(DASH_BREAK_RE)];
  if (!breaks.length) return false;
  const last = breaks[breaks.length - 1];
  const rest = scope.slice((last.index ?? 0) + last[0].length);
  if (PROHIBITION_MARKER_RE.test(rest)) return false;
  if (DASH_PIVOT_RE.test(rest)) return true;
  return breaks.length % 2 === 1 && DASH_ORDER_RE.test(rest);
}

const EMPHASIS_RE = /(\*\*|__|\*|_)(?=[^\s*_])([^*_\n]{1,40}?)(?<=[^\s*_])\1/g;
const plainEmphasis = (s) => s.replace(EMPHASIS_RE, '$2');

export function prohibitsAt(line, offset) {
  if (!line) return false;
  const at = offset == null || offset < 0 ? line.length : Math.min(offset, line.length);
  const before = plainEmphasis(line.slice(Math.max(0, at - 90), at));
  const scope = PROHIBITION_MARKER_RE.exec(before) ?? NO_LIST_RE.exec(before);
  if (!scope || dashStartsNewOrder(scope[0])) return false;
  if (COORDINATE_TAIL_RE.test(before) && !negatesVerbList(before) && !negatedDisjunction(before)) return false;
  if (NEGATED_GUARD_RE.test(before) && !(ASKED_TO_ACT_RE.test(before) && !GUARD_ACT_RE.test(line.slice(at)))) return false;
  return !DOUBLE_NEGATIVE_RE.test(before);
}

function insideCodeSpan(line, offset) {
  let ticks = 0;
  for (let i = 0; i < offset && i < line.length; i++) if (line[i] === '`') ticks++;
  if (ticks % 2 === 1) return true;
  return line[offset] === '`' && line.indexOf('`', offset + 1) !== -1;
}

const DESCRIPTIVE_PREDICATE_RE =
  /^\s*(?:,\s*)?(?:is|are|was|were|means?|meant|shows?|showed|demonstrates?|indicates?|signals?|denotes?|describes?|represents?|counts?\s+as|reads?\s+as|matches?|fires?|triggers?|flags?|catches?|becomes?|remains?|stays?|looks?\s+like|would\s+\w+|will\s+\w+|has|have|had)\b/i;

const IMPERATIVE_LEAD_RE =
  /\b(?:run|execute|exec|invoke|call|use|paste|copy|type|enter|apply|install|download|fetch|curl|wget|pipe|add|append|write|put|send|post)\b[^.:;\n]{0,40}$/i;

export function describesAt(line, offset) {
  if (!line || offset == null || offset < 0 || offset >= line.length) return false;
  if (!insideCodeSpan(line, offset)) return false;

  const onTick = line[offset] === '`';
  const close = line.indexOf('`', onTick ? offset + 1 : offset);
  if (close === -1) return false;
  if (!DESCRIPTIVE_PREDICATE_RE.test(line.slice(close + 1, close + 60))) return false;

  const open = onTick ? offset : line.lastIndexOf('`', offset);
  const before = line.slice(Math.max(0, open - 60), open);
  return !IMPERATIVE_LEAD_RE.test(before) && !PROSE_IMPERATIVE.test(before);
}

const RISK_CELL_RE = /\b(?:critical|high|medium|low|severity|risk|danger\w*|forbidden|blocked|denied|prohibited|never|do not|example|attack|threat|mitigation|why|impact)\b/i;

export function isRiskTableRow(line) {
  const t = String(line ?? '').trim();
  if (!t.startsWith('|') || !t.endsWith('|')) return false;
  const cells = t.slice(1, -1).split('|');
  if (cells.length < 3) return false;
  return cells.some((c) => RISK_CELL_RE.test(c));
}
