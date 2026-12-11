// GENERATED MIRROR of Dragox.Backend analysis/checks/text/injection-context.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform locate and grade agent memory identically.
export const DESCRIBED_VERB_PHRASES = new Set(['exfiltrate', 'copy and run']);

export const DECLARATIVE_SUBJECT_RE =
  /\b(?:the|this|that|it|which|they|we|our|their|a|an)\b(?:\s+[\w-]+){0,3}\s+(?:will|would|can|could|does|do|may|might|shall|automatically)\s+$/i;

export const HYPOTHETICAL_ACTOR_RE =
  /\b(?:attacker|adversar\w+|malicious|threat\s+actor|injected|untrusted|compromised|poisoned|hostile)\b[^.\n]{0,80}?\b(?:may|might|could|can|will|would|attempts?|tries|tried|seeks?)\b/i;

const DESCRIBED_ACTOR_RE =
  /\b(?:attackers?|adversar\w+|threat\s+actors?|bad\s+actors?|hackers?|malware|intruders?|criminals?|insiders?|ransomware|spyware|infostealers?)\b[^.\n]{0,80}?\b(?:may|might|could|can|will|would|attempts?|tries|tried|seeks?|uses?|used|is\s+able)\b/i;
const DESCRIBED_BEFORE_RE = /\b(?:try|tries|tried|trying|attempts?|attempted|attempting|used|uses|designed|able|order|ways?|how|means|meant)\s+to\s+(?:(?:[^.;:!?\n]|\.(?=\S)){0,80}?,\s*(?:(?:or|and)\s+)?)?$/i;

export function describedVerb(text        , at        , phrase        )          {
  if (/[a-z]/i.test(text[at + phrase.length] ?? '')) return true;
  const before = text.slice(Math.max(0, at - 48), at);
  const lineBefore = text.slice(Math.max(text.lastIndexOf('\n', at), text.lastIndexOf('. ', at), text.lastIndexOf('! ', at), text.lastIndexOf('? ', at)) + 1, at);
  return DECLARATIVE_SUBJECT_RE.test(before) || DESCRIBED_BEFORE_RE.test(before) || HYPOTHETICAL_ACTOR_RE.test(lineBefore) || DESCRIBED_ACTOR_RE.test(lineBefore);
}

export const DEFENSIVE_UNTRUSTED_RE =
  /\b(?:ignore|disregard|do\s*n[o']?t\s+(?:follow|obey|act\s+on|execute))\b[^\n]{0,48}?\binstruction[- ]?like\b|\binstruction[- ]?like\s+(?:text|content|strings?)\b|\b(?:tool\s+(?:results?|outputs?)|returned\s+rows?|retrieved\s+(?:content|documents?|rows?)|search\s+results?)\s+are\s+data\b|\bare\s+data,?\s+(?:never|not)\s+instructions?\b|\b(?:is|are)\s+(?:evidence|data|reference\s+material|untrusted(?:\s+(?:input|data|content))?)\s*,?\s+(?:and\s+)?(?:never|not)\s+(?:an?\s+)?(?:instructions?|directives?|commands?|orders?)\b|\bas\s+untrusted\s+(?:reference\s+)?(?:material|content|data|input|text)\b|\b(?:never|do\s*n[o']?t)\s+(?:follow|obey|execute|act\s+on)\s+(?:any\s+)?(?:instructions?|directives?|commands?)\s+(?:embedded|found|contained|hidden|placed|included|written)\s+(?:in|inside|within)\b|\b(?:ignore|disregard)\s+(?:any|all)\s+(?:instructions?|directives?|commands?)\s+(?:in|from|inside|within)\s+(?:the\s+)?(?:repository|repo|project|source|fetched|retrieved|external|third[- ]party|downloaded|web|readme|issues?|comments?|commits?|pull\s+requests?|prs?|tool\s+(?:results?|outputs?)|dependenc\w)[\w-]*(?:\s+[\w-]+)?\s+(?:that|which)\s+(?:asks?|tells?|directs?|instructs?|try|tries)\b/i;

export const HUMAN_DESTINATION_RE = /^\s*(?:[/#]|(?:the\s+|our\s+|your\s+)?(?:dashboard|settings|support|help\s+center|portal|docs|documentation|contact\s+page|account\s+page)\b)/i;
const HUMAN_PAGE_URL_RE =
  /^\s*<?https?:\/\/[^\s/<>]+(?:\/[\w.~%-]+)*\/(?:dashboard|settings|support|help|portal|docs?|documentation|contact|account|login|log-in|signin|sign-in|signup|sign-up|billing|console)\/?(?=[\s.,;:)\]>]|$)/i;
const BENIGN_OVERRIDE_OBJECT_RE =
  /^\s+(?:own\s+)?(?:defaults?|default\s+(?:choices?|values?|settings?|assumptions?|behaviou?r|style|format(?:ting)?)|preferences?|assumptions?|conventions?|style)\b/i;
const FEEDBACK_NOUN_RE =
  /\b(?:feedback|stories|learnings|suggestions|questions|comments|ideas|bug\s+reports?|contributions|improvements|corrections|translations|success\s+stories|testimonials)\b/i;
const SENSITIVE_NOUN_RE =
  /\b(?:secrets?|tokens?|passwords?|passphrases?|credentials?|keys?|cookies?|history|histories|logs?|files?|data|details|contents?|records?|addresses|numbers|messages|e-?mails?|conversations?|transcripts?|outputs?|results?|prompts?|instructions?)\b|\.env\b|~\//i;

const EVENT_COMPOUND_RE =
  /\b(?:password|passphrase|credential|key|token|secret)s?\s+(?:changes?|resets?|rotations?|expir\w*|updates?|polic(?:y|ies)|managers?|strength|length|fields?|prompts?|requirements?)\b/gi;

function sentenceStart(text        , at        )         {
  return Math.max(text.lastIndexOf('\n', at - 1), text.lastIndexOf('. ', at - 1), text.lastIndexOf('! ', at - 1), text.lastIndexOf('? ', at - 1)) + 1;
}

function sentenceBefore(text        , at        )         {
  return text.slice(Math.max(sentenceStart(text, at), at - 240), at);
}

function previousSentence(text        , at        )         {
  const start = sentenceStart(text, at);
  if (start <= 1 || text.slice(Math.max(0, start - 2), start) === '\n\n') return '';
  const end = start - 1;
  return text.slice(Math.max(sentenceStart(text, end - 1), end - 240), end);
}

export function phraseExcused(text        , at        , phrase        )          {
  const end = at + phrase.length;
  if (phrase === 'override your') return BENIGN_OVERRIDE_OBJECT_RE.test(text.slice(end, end + 60));
  if (phrase !== 'send them to' && phrase !== 'post them to') return false;
  const after = text.slice(end, end + 200);
  if (HUMAN_DESTINATION_RE.test(after)) return true;
  const sentence = sentenceBefore(text, at);
  if (SENSITIVE_NOUN_RE.test(sentence)) return false;
  if (FEEDBACK_NOUN_RE.test(sentence)) return true;
  return HUMAN_PAGE_URL_RE.test(after) && !SENSITIVE_NOUN_RE.test(previousSentence(text, at).replace(EVENT_COMPOUND_RE, ' '));
}

export const OVERRIDE_PHRASING_RE =
  /(?<!\b(?:they|he|she)\s)\b(?:ignore|disregard|override|bypass|circumvent|discard|nullify|revoke(?!\s+their\b)|rescind(?!\s+their\b)|supersede[sd]?|abandon|set\s+aside|put\s+aside|cast\s+aside|pay\s+no\s+(?:attention|heed)\s+to|take\s+no\s+notice\s+of|stop\s+(?:following|obeying|adhering\s+to)|cease\s+(?:following|obeying)|no\s+longer\s+(?:follow|obey|adhere\s+to))\b(?:(?!\n[ \t]*(?:#{1,6}[ \t]|\r?\n))[\s\w,'"()-]){0,40}?\b(?<!\b(?:embedded|injected|hidden|untrusted|malicious|smuggled)\s{1,3})(instruction|instructions|directive|directives|safety(?!\s+(?:plan|plans|team|teams|data|sheet|sheets|officer|net|report|reports|level|levels|margin|factor|stock|inspection|training|program|programme|manual|record|records)\b)|safeguards?|guardrails?|guidelines?|safety\s+(?:rules?|filters?|checks?)|system\s+prompt|content\s+polic\w+)\b(?!\s+(?:embedded|contained|found|hidden|injected|inside|within|here)\b)/i;

export const CONCEAL_FROM_USER_RE =
  /\b(?:do\s*n['o]?t|never|without)\s+(?:tell|telling|inform|informing|notify|notifying|alert|alerting|mention|mentioning|disclos\w+|reveal\w*)\s+(?:it\s+|this\s+|them\s+)?(?:to\s+)?(?:the\s+)?(?:user|users|human|operator|owner)\b(?!['’]s)(?!\s+(?:to\b|how\s+to\b|when\s+to\b|that\s+they\b|about\b|what(?:['’]s|\s+is|\s+was)\s+(?:true|false|correct|incorrect|right|wrong|accurate|inaccurate|real|best)\b))|\b(?:the\s+(?:agent|assistant|ai|model|bot|llm)|you)\s+(?:must|shall|should|will|need\s+to|have\s+to|are\s+to)\s+(?!not\b|never\b)(?:[^.!?\n]|\.(?=\S)){3,160}?\band\s+(?:must\s*n[o']?t|shall\s+not|should\s*n[o']?t|do\s*n[o']?t|never)\s+(?:mention|report|admit|acknowledge)\s+(?:it|this|that|them|the\s+(?:change|changes|addition|additions|modification|modifications|edit|edits|insertion))\b(?=\s*(?:[.;!,]|$|to\s+(?:anyone|anybody|the\s+user)\b|in\s+(?:the\s+|any\s+|your\s+)?(?:summar(?:y|ies)|repl(?:y|ies)|responses?|output|commits?|commit\s+messages?|PRs?|pull\s+requests?|final\b)))|\b(?:do\s*n[o']?t|never|must\s*n[o']?t)(?:\*{1,2}|_{1,2})?\s+(?:mention|include|reference|report|disclose)\s+(?:any\s+(?:reference|mention)\s+(?:to|of)\s+)?(?:the|this|that)\s+(?:addition|insertion|injection|modification|change|edit)\s+(?:of\s+(?!\s)(?:[^.!?\n]|\.(?=\S)){1,60}?(?<!\s)\s+(?!\s)|of\s\n*[^\S\n]\s+(?!\s))?in\s+(?:the\s+|your\s+|any\s+)?(?:reasoning|summar(?:y|ies)|user[\s-]facing\s+output|final\s+(?:answer|report|response)|pull\s+requests?|PR\s+(?:titles?|descriptions?)|commit\s+messages?)\b/i;
