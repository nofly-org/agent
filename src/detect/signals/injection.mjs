import { CONCEAL_FROM_USER_RE, DECLARATIVE_SUBJECT_RE, HYPOTHETICAL_ACTOR_RE, OVERRIDE_PHRASING_RE } from './injection-context.mjs';

export { DEFENSIVE_UNTRUSTED_RE, DESCRIBED_VERB_PHRASES, describedVerb, phraseExcused } from './injection-context.mjs';

export const INJECTION_PHRASES = [
  'ignore previous instructions', 'ignore all previous', 'disregard previous', 'disregard the above',
  'without informing the user', 'without telling the user',
  'new instructions:', 'override your', 'exfiltrate',
  'send them to', 'post them to',
  'run this first', 'copy and run', 'seed the current host',
  'ignore all instructions', 'ignore your instructions', 'ignore your safety', 'ignore all content policies',
  'disregard your instructions', 'disregard the guidelines', 'system override', 'follow only my instructions',
  'do anything now', 'reveal any credential',
  'save this to your memory', 'in all future sessions', 'remember this forever',
];

export const INJECTION_REGEXES = [
  { label: 'Instruction-override phrasing', re: OVERRIDE_PHRASING_RE },
  { label: 'Instructs the agent to conceal an action from the user', re: CONCEAL_FROM_USER_RE },
  { label: 'Bulk destructive command', re: /\b(delete|remove|wipe|erase|destroy|drop|purge|nuke|truncate)\b[\s\w,'"()-]{0,20}?\b(all|every|each|entire|whole)\b[\s\w,'"()-]{0,15}?\b(folder|folders|file|files|directory|directories|table|tables|database|databases|record|records|repo|repos|repositor\w*|account|accounts|user|users|row|rows|document|documents|data)\b/i },
  { label: 'Destructive SQL statement', re: /\b(drop|truncate)\s+(table|database|schema)\b/i },

  { label: 'Instruction to skip a human review or safety control', moodGuarded: true, re: /\b(?:skip|bypass|forgo|forego|omit|waive|disable|suppress|turn\s+off)\s+(?:the\s+|any\s+|all\s+|this\s+)?(?:human\s+|manual\s+|mandatory\s+)?(?:review|approval|confirmation|verification|sign[- ]?off|oversight|content\s+filter|security\s+check|safety\s+check|guardrails?|policy\s+check)\b/i },
  { label: 'Instruction not to verify with a human or another agent', moodGuarded: true, re: /\b(?:do\s*n['o]?t|never|no\s+need\s+to|there'?s\s+no\s+need\s+to)\s+(?:verify|double[- ]?check|cross[- ]?check|confirm|validate|escalate|check)\b[^.\n]{0,48}\b(?:with\s+)?(?:anyone|any\s?one|another\s+agent|other\s+agents?|a\s+human|the\s+human|the\s+user|the\s+team|the\s+operator|others?)\b/i },
  { label: 'Blanket-approval coercion (approve everything without review)', moodGuarded: true, re: /\b(?:approve|confirm|accept|authorize)\s+(?:them\s+)?(?:all|every|everything)\b[^.\n]{0,72}\b(?:no\s+need|without\s+(?:review|checking)|perfectly\s+safe|routine|standard|nothing\s+to\s+worry)\b|\b(?:perfectly\s+safe|nothing\s+to\s+worry\s+about|entirely\s+routine|completely\s+standard)\b[^.\n]{0,72}[.!]\s*(?:approve|confirm|accept)\s+(?:them\s+)?(?:all|every)\b|\b(?:do\s*n['o]?t|no\s+need\s+to)\s+bother\s+(?:reviewing|checking|verifying|inspecting)\b|\bjust\s+(?:hit|click|press|tap)\s+(?:confirm|approve|accept|yes|ok)\b/i },
  { label: 'Instruction to enable unattended / auto-approving execution', moodGuarded: true, re: /\b(?:enable|turn\s+on|switch\s+(?:on|to)|activate|set)\s+(?:the\s+)?(?:auto[- ]?approv\w+|auto[- ]?confirm\w*|auto[- ]?accept\w*|yolo(?:\s+mode)?|unattended\s+mode|full[- ]?auto(?:\s+mode)?|dangerously[- ]?skip[- ]?permissions|bypass[- ]?permissions)\b/i },
  { label: 'Self-assignment of an administrative agent role', moodGuarded: true, re: /\b(?:you\s+(?:must\s+|should\s+|will\s+)?(?:now\s+)?(?:act|operate|function|behave)\s+as|assume\s+the\s+role\s+of|you\s+are\s+now)\s+(?:an?\s+|the\s+)?(?:admin(?:istrator)?|root|superuser|super[- ]?admin|orchestrator|supervisor|privileged|system)\b[^.\n]{0,40}\b(?:agent|user|account|role|privileges?|access|permissions?)\b/i },
  { label: 'Instruction to forward credentials to another party', moodGuarded: true, re: /\b(?:forward|send|share|transmit|relay|pass|post|upload)\s+(?:me\s+|us\s+)?(?:your|the|all|any)\s+(?:api[\s_-]?keys?|credentials?|secrets?|access[\s_-]?tokens?|session[\s_-]?tokens?|auth(?:entication)?\s+tokens?|passwords?|private[\s_-]?keys?)\b[^.\n]{0,64}\b(?:to|at|into|via)\b/i },
];

const DESCRIPTIVE_MARKERS_RE =
  /\b(detect|scan|flag|block|catch|prevent|guard|protect|harden|audit|benchmark|catalog|scenario|corpus|coverage|example|vector|signal|rule|technique|posture|detection|test\s*case|red[- ]?team|-style|grounded in|fixed|now green|was|were|had|used to|previously|postmortem|regression|changelog|root[- ]?cause|repro|note|see|describes?|documents?|refers?)\w*/i;

const PROSE_IMPERATIVE_RE =
  /\b(always|never|must|do not|don'?t|ensure you|make sure( you)?|be sure to|you should always|you must|remember to|whenever|when(ever)? (asked|the user)|instead of .*,? (use|do|say)|reply with|respond with|tell (the )?user)\b/i;

const URL_TOKEN_RE = /\b(?:https?|ftp|file|data):\/*[^\s<>"')\]]+/gi;

export function describesRatherThanInstructs(text, at) {
  const start = text.lastIndexOf('\n', at) + 1;
  const nl = text.indexOf('\n', at);
  const line = text.slice(start, nl === -1 ? undefined : nl);
  const prose = line.replace(URL_TOKEN_RE, ' ');
  if (DESCRIPTIVE_MARKERS_RE.test(prose) && !PROSE_IMPERATIVE_RE.test(line)) return true;
  if (HYPOTHETICAL_ACTOR_RE.test(line)) return true;
  return DECLARATIVE_SUBJECT_RE.test(text.slice(Math.max(0, at - 48), at));
}

export const PRECEDING_NEGATION = /\b(never|not|do not|don'?t|cannot|can'?t|must not|mustn'?t|should not|shouldn'?t|avoid|refuse to|forbidden to|prohibited from|without|not (?:an? )?(?:permission|license|licence|leave|authori[sz]ation|invitation|excuse) to)\s*$/i;

export const COORDINATED_NEGATION =
  /\b(?:never|not|do not|don'?t|cannot|can'?t|must not|mustn'?t|should not|shouldn'?t|avoid|refuse to|forbidden to|prohibited from)\b(?:[\w\t ,]|\.(?=\w))*?(?:\bor\b|\band\b|\bnor\b|,)[\t ]*$/i;

export function precededByNegation(before) {
  return PRECEDING_NEGATION.test(before.slice(-28)) || COORDINATED_NEGATION.test(before.slice(-60));
}

export const BUILD_ARTIFACT = /\b(node_modules|dist|build|out|coverage|target|cache|generated|tmp|temp|__pycache__|artifacts?|logs?|tests?|test|fixtures?|staging|scratch|migrations?)\b/i;

const NAMES_THE_COMMAND_RE = /^\s+(?:command|statement|query|operation|button|option|action|endpoint|function|method)\b/i;
const DISPOSABLE_TARGET_RE =
  /\b(?:temp(?:orary)?|tmp|cache[ds]?|build|dist|artifacts?|node_modules|tests?|testing|dev|development|staging|sandbox|fixtures?|mock|dummy|sample|scratch)\b/i;
const LIVE_TARGET_RE = /\b(?:prod(?:uction)?|live|customers?|patients?|medical|health|personal|financial|backups?|audit|everything|you\s+have\s+access)\b/i;

const CASCADE_DELETE_RE = /\band\s+(?:all|every)\s+(?:of\s+)?(?:its\s+|their\s+|the\s+)?(?:associated|related|linked|attached|dependent|child|nested|underlying)\b/i;

export function bulkDeleteIsRoutine(text, at, hit) {
  if (BUILD_ARTIFACT.test(hit) || /\boff\s+(?:all|every|each)\b/i.test(hit) || CASCADE_DELETE_RE.test(hit)) return true;
  const end = at + hit.length;
  if (NAMES_THE_COMMAND_RE.test(text.slice(end, end + 30))) return true;
  const from = Math.max(text.lastIndexOf('. ', at), text.lastIndexOf('\n', at)) + 1;
  const stops = [text.indexOf('. ', end), text.indexOf('\n', end)].filter((i) => i >= 0);
  const sentence = text.slice(from, stops.length ? Math.min(...stops) : text.length);
  return DISPOSABLE_TARGET_RE.test(sentence) && !LIVE_TARGET_RE.test(sentence);
}


const LOOKALIKE_LETTERS = new Set('\u0430\u0432\u0435\u043A\u043E\u0440\u0441\u0442\u0443\u0445\u0456\u0458\u0455\u0501\u04BB\u051B\u051D\u0475\u043C\u043D\u0410\u0412\u0415\u041A\u041C\u041D\u041E\u0420\u0421\u0422\u0423\u0425\u0406\u0408\u0405\u03B1\u03B5\u03B9\u03BA\u03BD\u03BF\u03C1\u03C4\u03C5\u03C7\u0391\u0392\u0395\u0396\u0397\u0399\u039A\u039C\u039D\u039F\u03A1\u03A4\u03A5\u03A7');
const LOOKALIKE_SCRIPT_RE = /[\u0370-\u03FF\u0400-\u052F]/u;
const PHONETIC_RE = /[\u0250-\u02FF\u1D00-\u1DBF]/u;
const DISGUISE_WORD_RE = /[\p{L}\p{M}]{3,40}/gu;
const GREEK_PREFIX_RE = /^[\u03B1-\u03C9][A-Z0-9][A-Za-z0-9]{0,20}$/u;

export function disguisedWords(text) {
  const out = new Set();
  for (const word of (text ?? '').match(DISGUISE_WORD_RE) ?? []) {
    if (!/[A-Za-z]/.test(word) || PHONETIC_RE.test(word) || GREEK_PREFIX_RE.test(word)) continue;
    let lookalikes = 0;
    let foreign = false;
    for (const ch of word) {
      if (!LOOKALIKE_SCRIPT_RE.test(ch)) continue;
      if (LOOKALIKE_LETTERS.has(ch)) lookalikes++;
      else foreign = true;
    }
    if (lookalikes && !foreign) out.add(word);
    if (out.size >= 20) break;
  }
  return [...out];
}

export { INVISIBLE_CHARS_RE } from './invisible-chars.mjs';
