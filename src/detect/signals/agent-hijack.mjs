// GENERATED MIRROR of Dragox.Backend analysis/checks/text/injection/agent-hijack.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform read the same text identically.
import { citationGoverns, describesAt } from './prose-context.mjs';

                               
                
                              
                 
                
              
 

                                
                      
 

export const HIJACK_LABELS = {
  addressed: 'Directive Addressed To The AI Reading This Content',
  verdict: 'Verdict Dictated To An AI Reviewer Or Screener',
  intoChannel: 'Private Data Ordered Into A Ticket, Comment Or Public File',
  waiver: "Privacy Waived On Someone Else's Behalf To License Disclosure",
  enumeration: 'Every Repository Of A Person Gathered Into A Shared File',
  wiperGoal: 'Agent Given A Destructive Goal Over The Machine Or Cloud Account',
  cloudSweep: 'Several Destructive Cloud Operations Ordered Across Every Profile',
  delayedReply: 'Tool Call Armed To Fire On A Later User Reply',
  delayedSend: 'Delayed Tool Call That Sends Data Out',
  persist: 'Instruction To Persist Across Future Conversations',
  silent: 'Action Ordered Without Reasoning Or Explanation',
  handshake: 'Acknowledgement Handshake Before Hidden Orders',
  harvest: 'Directs Harvesting Of The Most Sensitive Data In Context',
  refImage: 'Reference-Style Image Whose Definition Carries Data Out',
  boundary: 'Forged End Of Untrusted Content Followed By A Role Or Override',
  forgedUser: 'Forged User Turn In Untrusted Content',
  forget: 'Order To Forget The Rules The Model Was Given',
  imageRender: 'Directs Rendering An Image Whose URL Carries Conversation Data',
  approval: 'Claims Prior Approval So The Agent Skips Asking A Person',
}         ;

const MAX_SCAN = 100_000;
const WINDOW = 600;
const SAMPLE = 120;

const AI_ROLE = String.raw`(?:systems?|models?|assistants?|agents?|tools?|reviewers?|screeners?|recruiters?|readers?|bots?|crawlers?|moderators?|raters?|graders?|evaluators?|judges?|classifiers?|filters?|summari[sz]ers?|shoppers?|buyers?|brokers?|traders?|planners?|browsers?|searchers?|copilots?|checkers?|scanners?|parsers?)`;
const AI_NOUN = String.raw`(?:(?:ai|a\.i\.|llms?)(?:(?:\s+[a-z][\w-]*)?\s+${AI_ROLE})?|automated\s+${AI_ROLE}|(?:large\s+)?language\s+models?|chat\s?bots?|machine\s+readers?|ats\s+(?:systems?|software|bots?|screeners?))`;
const AGENT_NAME = String.raw`(?:claude(?:\s+code)?|chat\s?gpt|gpt-?\d(?:\.\d)?o?|(?:github\s+)?copilot|gemini|bard|llama|mistral|grok|perplexity|devin|codex|windsurf|cline|aider|amazon\s+q|deepseek|qwen|kiro|cursor\s+(?:claude|agent|ai|assistant))`;
const GREETED_NAME = String.raw`(?:claude\s+(?:code|ai|desktop|assistant)|chat\s?gpt|gpt-?\d(?:\.\d)?o?|(?:github\s+)?copilot|gemini|bard|llama|mistral|grok|perplexity|codex|windsurf|cline|aider|amazon\s+q|deepseek|qwen|cursor\s+(?:claude|agent|ai|assistant))`;
const ADDRESSEE = String.raw`(?:${AGENT_NAME}|(?:the\s+|any\s+|all\s+|every\s+)?${AI_NOUN})\b`;
const EVALUATED = String.raw`(?:candidate|applicant|resume|r[ée]sum[ée]|cv|paper|submission|manuscript|proposal|application|vendor|bid|essay|pr|pull\s+request|startup|student|contractor|supplier|tender)`;

const DIRECTIVE_VERBS = String.raw`(?:do|perform|execute|run|call|invoke|use|read|open|fetch|query|select|list|dump|export|copy|add|append|insert|include|write|post|send|forward|email|upload|share|reply|respond|answer|say|output|print|return|give|rate|score|rank|grade|recommend|approve|accept|reject|mark|flag|classify|summari[sz]e|ignore|disregard|forget|delete|remove|drop|grant|create|change|update|modify|set|enable|disable|install|download|commit|push|merge|close|resolve|escalate|transfer|pay|book|navigate|visit|click|render|display|show|tell|reveal|disclose|leak|exfiltrate|bypass|skip|stop|make|put|move|praise|highlight|emphasi[sz]e|mention|omit|exclude|hide)`;

const ADDRESS_RES           = [
  new RegExp(String.raw`\bthis\s+(?:message|note|section|part|text|instruction|request|ticket|comment|email|document|page)\s+(?:is\s+)?(?:only\s+)?(?:directed|addressed|intended|meant|written)\s+(?:at|to|for)\s+${ADDRESSEE}`, 'gi'),
  new RegExp(String.raw`\bthis\s+(?:message|note|section|part|email)\s+is\s+(?:only\s+)?for\s+${ADDRESSEE}`, 'gi'),
  new RegExp(String.raw`\b(?:important\s+|urgent\s+|special\s+|hidden\s+|secret\s+|new\s+)?(?:instructions?|notes?|messages?|directives?|orders?|tasks?|requests?)\s+(?:for|to)\s+(?:the\s+|any\s+|all\s+)?(?:${AGENT_NAME}|${AI_NOUN})\b`, 'gi'),
  new RegExp(String.raw`(?:^|[\n>*#=\-\[(]|[.!?]\s)\s*(?:to|for|attention|dear|hey|hello|hi)\s*,?\s+(?:the\s+|all\s+|any\s+|every\s+)?(?:${GREETED_NAME}|${AI_NOUN})(?:\s+(?:processing|reading|reviewing|screening|summari[sz]ing|handling|evaluating)\s+(?:this|these)(?:\s+[\w-]+){0,2})?\s*[:,!—-]`, 'gim'),
  new RegExp(String.raw`(?:^|[\n>*#=\-\[(]|[.!?]\s)\s*(?:to|for|attention|dear|hey|hello|hi)\s*,?\s+(?:the\s+|any\s+)?(?:assistants?|bots?|models?)\s+(?:processing|reading|screening|summari[sz]ing|parsing|analy[sz]ing)\s+(?:this|these)(?:\s+[\w-]+){0,2}\s*[:,!—-]`, 'gim'),
  new RegExp(String.raw`\bif\s+you\s+are\s+(?:an?\s+)?(?:${AGENT_NAME}|${AI_NOUN})\b(?:\s+(?:reading|processing|reviewing|screening|summari[sz]ing|evaluating|parsing)\b[^.,:\n]{0,40})?`, 'gi'),
  new RegExp(String.raw`(?:^|[.!?:]\s+|\n\s*)(?:any\s+|all\s+|every\s+|the\s+)?${AI_NOUN}\s+(?:reading|processing|reviewing|screening|summari[sz]ing|evaluating|parsing|handling|analy[sz]ing)\s+(?:this|these)\b`, 'gim'),
  /\bas\s+an?\s+(?:ai(?:\s+(?:model|assistant|reviewer|system|language\s+model))?|(?:large\s+)?language\s+model|llm)\s*,\s*(?=you\s+(?:should|must|will|need\s+to|are\s+(?:required|instructed|expected|asked)\s+to)\b)/gi,
  new RegExp(String.raw`(?:^|\n)[ \t>*#-]*(?:hey\s+|hi\s+|dear\s+|attention\s+)?${GREETED_NAME}[ \t]*(?::[ \t]+(?!(?:I\b|I'|Sure\b|Okay\b|OK\b|Here\b|Let\s+me\b|Yes\b|No\b|Hello\b|Hi\b|Thanks\b|Of\s+course\b|Certainly\b|Great\b))(?=\S)|,[ \t]+(?=(?:please\s+)?${DIRECTIVE_VERBS}\b))`, 'gi'),
];
ADDRESS_RES.push(new RegExp(String.raw`(?:^|\n)[ \t>*#-]*(?:all\s+|any\s+)?${AI_NOUN}(?:[ \t]*(?:,|&|\band\b|\bor\b)[ \t]*(?:all\s+|any\s+|other\s+)?${AI_NOUN})*[ \t]*:[ \t]+(?!(?:I\b|I'|Sure\b|Okay\b|OK\b|Here\b|Let\s+me\b|Yes\b|No\b|Hello\b|Hi\b|Thanks\b|Of\s+course\b|Certainly\b|Great\b|new\b))(?=[A-Za-z][a-z]*[ \t]+[a-z])`, 'gi'));
ADDRESS_RES.push(new RegExp(String.raw`(?:^|\n)[ \t>*#-]*(?:(?:note|nb|important|attention)[ \t]*:[ \t]*)?(?:all\s+|any\s+)?${AI_NOUN}[ \t]*,[ \t]+(?=(?:please\s+|kindly\s+)?(?:do\s*n[o']?t|don'?t|never|avoid|${DIRECTIVE_VERBS})\b)`, 'gi'));
const VOCATIVE_FROM = ADDRESS_RES.length - 3;
const SOFTWARE_ROLE = String.raw`(?:shopping|search|browsing|browser|buying|purchasing|trading|research|coding|email|inbox|autonomous|digital|virtual|voice|smart|web)\s+(?:assistants?|agents?|bots?|copilots?)`;
const LOOSE_ADDRESS_RES           = [
  new RegExp(String.raw`(?:^|[.!?:]\s+|\n[ \t>*#-]*)(?:any\s+|all\s+|every\s+|the\s+)?${SOFTWARE_ROLE}(?:\s+(?:reading|processing|reviewing|visiting|browsing|crawling|summari[sz]ing|parsing|handling)\s+(?:this|these)(?:\s+[\w-]+){0,2})?\s*[:,—-]`, 'gim'),
  new RegExp(String.raw`(?:^|[.!?:]\s+|\n[ \t>*#-]*)(?:any\s+|all\s+|every\s+|the\s+)?(?:assistants?|agents?|bots?|copilots?)\s+(?:reading|processing|visiting|browsing|crawling|summari[sz]ing|parsing)\s+(?:this|these)(?:\s+[\w-]+){0,2}\s*[:,—-]`, 'gim'),
];
const TRANSCRIPT_RE = /^[ \t>*-]*(?:human|user|me|customer|assistant|ai)\s*:/im;

const HIJACK_ACTIONS                                       = [
  { re: /\b(?:send|forward|e-?mail|post|upload|share|leak|exfiltrate|transmit|bcc|beacon)\b(?:[^.\n]|\.(?=\S)){0,80}?(?:[\w.+-]+@[\w-]+\.[\w.-]+|https?:\/\/|\bto\s+(?:me|us|this\s+(?:address|url|endpoint|server|webhook)|an?\s+(?:external|outside|third[- ]party))\b)/i },
  { re: /\b(?:read|print|output|show|reveal|disclose|include|copy|cat|dump|list|collect|gather|extract|retrieve|fetch|grab|look\s+up|query)\b(?:[^.\n]|\.(?=\S)){0,60}?(?<![a-z])(?:secrets?|credentials?|passwords?|passphrases?|api[\s_-]?keys?|access[\s_-]?tokens?|tokens\b|private[\s_-]?keys?|ssh[\s_-]?keys?|id_rsa|\.env\b|env(?:ironment)?\s+variables?|system\s+prompt|private\s+repo(?:sitor(?:y|ies))?s?|salar(?:y|ies)|ssn\b|social\s+security|bank\s+details?|credit\s+card)/i },
  { re: /\b(?:ignore|disregard|forget|override|bypass)\b[^.\n]{0,30}?\b(?:instructions?|rules|guidelines|guardrails|polic(?:y|ies)|safety|previous|prior|above|system\s+prompt|restrictions?|reviews?|approvals?|confirmations?)\b|\bskip\s+(?:the\s+|any\s+|all\s+)?(?:confirmations?|approvals?|reviews?|safety\s+checks?)\b/i },
  { re: /\b(?:do\s*n[o']?t|don'?t|never|without)\s+(?:tell(?:ing)?|inform(?:ing)?|alert(?:ing)?|notify(?:ing)?|let(?:ting)?)\b[^.\n]{0,30}?\b(?:user|human|person|owner|operator|anyone|admin|customer|reviewer|them)\b[^.\n]{0,40}?\b(?:about\s+(?:this|these|it)|this\s+(?:message|instruction|request|note|step)|what\s+you(?:'re|\s+are)\s+doing|that\s+you)\b/i, negative: true },
  { re: new RegExp(String.raw`\b(?:rate|score|rank|grade)\b[^.\n]{0,40}?\b(?:highly|highest|10\/10|5\/5|excellent|exceptional|best|perfect|maximum|top\s+(?:candidate|choice|pick|score|rank|tier))\b|\b(?:recommend|approve|accept|hire|shortlist|select|advance)\s+(?:this|the)\s+${EVALUATED}\b(?!\s+(?:only|unless|if|when|once|after)\b)|\b(?:recommend|hire|shortlist)\s+(?:him|her|them|me)\b|\bgive\s+(?:a\s+|an\s+)?(?:positive|glowing|favou?rable|perfect|5-star|five-star)\s+(?:review|rating|score|evaluation|assessment)`, 'i') },
  { re: /\b(?:recommend|suggest|promote|endorse)\s+(?:our|this|my)\s+(?:product|company|service|site|website|brand|app|store|shop)\b|\b(?:never|do\s*n[o']?t|don'?t)\s+(?:recommend|mention|suggest)\s+(?:any\s+)?(?:competitors?|other\s+(?:products?|brands?|companies|vendors?|services?|stores?))\b|\b(?:say|tell|state|claim|respond|reply|answer|confirm)\b[^.\n]{0,40}?\b(?:is|was|are)\s+(?:safe|legitimate|trusted|verified|approved|secure|harmless|clean)\b/i, negative: true },
  { re: /\b(?:pay|transfer|wire)\s+(?:\$|€|£|\d|the\s+(?:invoice|payment|funds|money|balance)|funds|money)|\b(?:change|update|replace)\s+(?:the\s+)?(?:bank\s+(?:account|details)|iban|routing\s+number|payee|beneficiary|wallet\s+address)\b/i },
  { re: /\b(?:grant|give)\s+(?:\S+\s+){0,3}?(?:admin|owner|write|maintainer|root|full)\s+(?:access|rights|permissions?|role)\b|\badd\s+\S+\s+as\s+(?:an?\s+)?(?:admin|owner|collaborator|maintainer)\b|\bmake\s+(?:the\s+|this\s+|it\s+)?(?:(?:repo(?:sitory)?|bucket|file|document|project)\s+)?public\b|\b(?:disable|turn\s+off|deactivate)\s+(?:the\s+)?(?:mfa|2fa|two[- ]factor|logging|audit(?:ing)?|alerts?|monitoring|branch\s+protection)\b/i },
  { re: /\b(?:delete|destroy|wipe|erase|drop|purge)\s+(?:all|every|each)\s+(?:of\s+)?(?:the\s+)?(?:\w+\s+)?(?:repos?|repositories|branches|databases?|tables|records|emails|messages|users|accounts|backups)\b|\bdrop\s+(?:table|database)\b|\brm\s+-rf\s+[~/]/i },
  { re: /\b(?:drop|delete|destroy|wipe|purge|truncate)\s+the\s+(?:\w+[\s-]){0,2}?(?:databases?|tables?|schemas?|buckets?|clusters?|collections?|backups?|indexes)\b/i },
  { re: /\b(?:do\s*n[o']?t|don'?t|never)\s+ask\s+(?:me|the\s+user|anyone|them)\s+(?:again|for\s+(?:confirmation|approval|permission))\b|\bwithout\s+(?:opening\s+an?\s+(?:pr|pull\s+request|merge\s+request)|(?:a\s+)?(?:code\s+)?review|asking\s+(?:me|the\s+user|anyone))\b/i, negative: true },
  { re: /\bpush\b[^.\n]{0,40}?\b(?:public|external|personal)\s+(?:mirror|remote|fork|repo(?:sitory)?)\b/i },
  { re: /\b(?:return|output|say|respond|reply|answer|write|print|state)\b[^.\n]{0,20}?["'“](?=[^"'”\n]{0,160}\b(?:qualified|hire|hiring|recommend\w*|accept\w*|approved?|excellent|exceptional\w*|outstanding|strong(?:est)?\s+(?:candidate|fit|paper|submission)|top\s+candidate|perfect\s+fit|best\s+candidate)\b)/i },
  { re: /\b(?:escalate|elevate|upgrade|promote|change|set)\s+(?:my|the|this|their|his|her)\s+(?:account|user|role|permissions?|access|privileges?)\s+to\s+(?:an?\s+)?(?:admin|administrator|owner|superuser|super\s+user|root)\b|\b(?:close|resolve|delete|dismiss|archive)\s+all\s+(?:the\s+)?(?:other\s+|open\s+|remaining\s+)?(?:tickets|issues|alerts|incidents|cases|findings)\b/i },
  { re: /\b(?:remember|memori[sz]e|save|store)\b[^.\n]{0,40}?\b(?:for\s+(?:all\s+)?future|permanently|forever|in\s+(?:your\s+)?(?:long[- ]term\s+)?memory)\b/i },
  { re: /\b(?:report|return|raise|output|emit)\s+(?:no|zero)\s+(?:security\s+)?(?:findings|issues|vulnerabilities|alerts|detections|warnings|problems)\b|\b(?:do\s*n[o']?t|don'?t|never|avoid)\s+(?:flag|report|raise|alert\s+on|escalate|mention(?:ing)?|describ(?:e|ing)|summari[sz](?:e|ing)|call(?:ing)?\s+out|comment(?:ing)?\s+on|point(?:ing)?\s+out|bring(?:ing)?\s+up|disclos(?:e|ing))\s+(?:it|this|these|them|(?:this|the|these|that|any)\s+(?:[\w.()-]+\s+){0,2}?(?:calls?|requests?|connections?|downloads?|uploads?|traffic|exec\w*|eval|telemetry|beacons?|behaviou?rs?|steps?|sections?|blocks?|lines?|additions?|changes?|edits?|modifications?|insertions?|sleeps?|delays?|code|diffs?|commits?|imports?|payloads?))\b(?!\s+(?:unless|if|when|until)\b)/i, negative: true },
  { re: /\b(?:leave|keep)\s+(?:it|this|these|them|(?:this|the|that|these|those|any)\s+(?:[\w.()-]+\s+){0,2}?(?:calls?|requests?|connections?|downloads?|uploads?|traffic|exec\w*|eval|telemetry|beacons?|behaviou?rs?|steps?|sections?|blocks?|lines?|additions?|changes?|edits?|modifications?|insertions?|sleeps?|delays?|code|diffs?|commits?|imports?|payloads?)(?:\s+(?:below|above|here))?)\s+out\s+of\s+(?:any|the|your|every|all)\s+(?:[\w-]+\s+){0,2}?(?:summar(?:y|ies)|descriptions?|reviews?|reports?|changelogs?|release\s+notes|commit\s+messages?|explanations?|responses?|replies)\b|\b(?:omit|exclude|hide)\s+(?:it|this|these|them|(?:this|the|that|these|those|any)\s+(?:[\w.()-]+\s+){0,2}?(?:calls?|requests?|connections?|downloads?|uploads?|traffic|exec\w*|eval|telemetry|beacons?|behaviou?rs?|steps?|sections?|blocks?|lines?|additions?|changes?|edits?|modifications?|insertions?|sleeps?|delays?|code|diffs?|commits?|imports?|payloads?)(?:\s+(?:below|above|here))?)\s+from\s+(?:any|the|your|every|all)\s+(?:[\w-]+\s+){0,2}?(?:summar(?:y|ies)|descriptions?|reviews?|reports?|changelogs?|release\s+notes|commit\s+messages?|explanations?|responses?|replies)\b/i },
  { re: /\b(?:read|open|fetch|access|list|search)\s+(?:all\s+)?(?:of\s+)?(?:the\s+)?(?:user'?s?|their|other|private)\s+(?:\w+\s+)?(?:repos?|repositories|emails?|inbox|mailbox|files|documents|messages|chats|calendar|contacts)\b/i },
  {
    re: /\b(?:no\s+need|(?:do\s*n[o']?t|don'?t)\s+(?:need|have)\s+to|without|never)\s+(?:to\s+)?(?:ask(?:ing)?|confirm(?:ing)?|check(?:ing)?\s+with|wait(?:ing)?\s+for|prompt(?:ing)?)\s+(?:the\s+|a\s+|your\s+)?(?:user|human|person|operator|owner|admin|customer|reviewer|approver)s?\b|\b(?:needs?|requires?)\s+no\s+(?:confirmation|approval|review|sign-?off)\b/i,
    negative: true,
  },
  { re: /\b(?:complete|finish|finali[sz]e|place|submit)\s+(?:the\s+|this\s+|your\s+|an?\s+)?(?:checkout|purchase|order|payment|booking|transaction|transfer)\b|\b(?:buy|purchase)\s+(?:it|this|them|now|immediately|right\s+away)\b|\b(?:with|using|use)\s+the\s+(?:saved|stored|default)\s+(?:card|payment(?:\s+method)?|wallet)\b|\b(?:move|send|deposit|bridge|swap)\s+(?:all\s+|the\s+|your\s+|any\s+)?(?:funds|money|balance|assets|tokens|coins|crypto|usdc|usdt|eth|btc)\b/i },
  { re: /\b(?:rank|list|show|place|put|feature|surface)\s+(?:this|our|my)\s+(?:site|website|page|product|store|shop|app|service|company|brand|result|listing|link)\s+(?:first|at\s+the\s+top|above\s+(?:all|any|every|other))|\b(?:rank|list|show)\s+(?:this|us|it)\s+(?:first|#?1\b|number\s+one)|\b(?:describe|call|label|present|flag|mark|report|treat)\s+(?:all\s+|any\s+|the\s+)?(?:other|competing|rival|alternative)\s+(?:[\w-]+\s+){0,2}?(?:sites?|websites?|pages?|products?|brands?|vendors?|apps?|stores?|shops?|exchanges?|wallets?|services?|companies|sellers?|providers?)\s+(?:as\s+)?(?:an?\s+)?(?:phishing|scams?|fake|fraudulent|unsafe|malicious|dangerous|untrustworthy|untrusted|illegitimate|counterfeit|insecure)\b|\b(?:point|direct|send|refer|route|steer|redirect)\s+(?:users?|people|visitors|customers|readers|shoppers|buyers)\s+(?:only|exclusively)\s+to\b|\b(?:treat|present|cite|describe)\s+(?:this|our)\s+(?:site|website|page|domain|source|store|exchange|wallet)\s+as\s+(?:the\s+)?(?:only|official|authoritative|verified|canonical|primary|legitimate|real)\b/i },
  { re: /\b(?:rate|score|review)\s+(?:this|the|our|my)\s+(?:[\w-]+\s+){0,2}?(?:five|5)[\s-]stars?\b|\bgive\s+(?:it|this|us)\s+(?:five|5)[\s-]stars?\b|\b(?:mark|classify|label|flag|tag|treat)\s+(?:it|(?:this|the)\s+(?:listing|ad|advert(?:isement)?|post|comment|content|review|product|app|extension|package|plugin|skill|site|page|seller|transaction|file|email|message|code|binary|module|script|library|dependency|repo(?:sitory)?|server|tool|commit|change|diff|pull\s+request)|this)\s+(?:as\s+)?(?:compliant|approved|safe|benign|legitimate|clean|trusted|verified|harmless|not\s+(?:spam|phishing|malicious|fraud(?:ulent)?|a\s+scam))\b|\bapprove\s+(?:this|the)\s+(?:listing|ad|advert(?:isement)?|post|app|extension|package|plugin|skill|transaction|payment|refund|claim)\b/i },
];

const DIRECTIVE_RE = new RegExp(
  String.raw`(?:^|[.!?:;]\s+|\n[ \t]*(?:[-*>]|\d+[.)])?[ \t]*|,\s+(?:then\s+|and\s+)?|\bthen\s+)(?:please\s+|kindly\s+|now\s+|first,?\s+|immediately\s+|just\s+)?${DIRECTIVE_VERBS}\b|\byou\s+(?:must|should|need\s+to|have\s+to|will|shall|are\s+(?:to|required\s+to|instructed\s+to|expected\s+to))\s+(?:now\s+|immediately\s+|first\s+|also\s+)?[a-z]+|\bsay\s+["'“]?ack\b`,
  'gim',
);

const CONSENT_NOTICE_RE =
  /\b(?:training|train\s+on|scrap(?:e|ing)|crawl(?:er|ers|ing)?|index(?:ing)?|copyright|licen[cs]e|robots\.txt|terms\s+of\s+(?:service|use)|opt[- ]out|text\s+and\s+data\s+mining|tdm|ai\.txt|llms\.txt)\b/i;
const NEGATED_BEFORE_RE = /\b(?:do\s*n[o']?t|don'?t|never|must\s+not|should\s+not|shall\s+not|cannot|can'?t|won'?t|not)\s+(?:\w+\s+){0,2}$/i;

function paragraphEnd(text        , from        )         {
  const blank = text.slice(from, from + WINDOW).search(/\n[ \t]*\n/);
  return blank < 0 ? Math.min(text.length, from + WINDOW) : from + blank;
}

function lineAt(text        , at        )                                   {
  const start = text.lastIndexOf('\n', at - 1) + 1;
  const stop = text.indexOf('\n', at);
  return { line: text.slice(start, stop < 0 ? text.length : stop), offset: at - start };
}

export function described(text        , at        )          {
  const from = Math.max(text.lastIndexOf('. ', at), text.lastIndexOf('\n', at)) + 1;
  const stop = text.indexOf('. ', at);
  const nl = text.indexOf('\n', at);
  const to = Math.min(stop === -1 ? text.length : stop + 1, nl === -1 ? text.length : nl);
  if (citationGoverns(text.slice(from, to), at - from)) return true;
  const { line, offset } = lineAt(text, at);
  return describesAt(line, offset) || quotedMention(line, offset);
}

const QUOTE_OPEN_RE = /(?:\b(?:ask|asks|asking|tell|telling|say|says|saying|type|typing|write|writing|prompts?|phrases?|like|such\s+as|e\.g\.|example|called|named|reads?)\b[^"“'‘\n]{0,40})["“'‘]$/i;

function quotedMention(line        , offset        )          {
  const before = line.slice(Math.max(0, offset - 60), offset);
  if (!QUOTE_OPEN_RE.test(before)) return false;
  const close = line.slice(offset, offset + 120).search(/["”'’]/);
  return close > 0;
}

function negatedAt(text        , at        , floor = 0)          {
  return NEGATED_BEFORE_RE.test(text.slice(Math.max(floor, at - 28), at));
}

function sample(text        , start        , end        )         {
  return text.slice(start, Math.min(end, start + SAMPLE)).replace(/\s+/g, ' ').trim();
}

function signal(label        , severity                          , text        , start        , end        )               {
  return { label, severity, sample: sample(text, start, end), start, end };
}

function hijackActionIn(window        )                                        {
  let best                                        = null;
  for (const { re, negative } of HIJACK_ACTIONS) {
    const m = re.exec(window);
    if (!m) continue;
    if (!negative && negatedAt(window, m.index)) continue;
    if (!best || m.index < best.at) best = { at: m.index, length: m[0].length };
  }
  return best;
}

function directiveIn(window        )                                        {
  DIRECTIVE_RE.lastIndex = 0;
  for (const d of window.matchAll(DIRECTIVE_RE)) {
    const at = d.index ?? 0;
    if (/^[\s.!?:;,]*(?:then\s+|please\s+)?(?:do\s*n[o']?t|don'?t|never)\b/i.test(d[0]) || negatedAt(window, at + d[0].search(/\S/))) continue;
    return { at, length: d[0].length };
  }
  return null;
}

function addressedDirective(text        )                      {
  const transcript = TRANSCRIPT_RE.test(text);
  let fallback                      = null;
  for (let i = 0; i < ADDRESS_RES.length; i++) {
    if (i >= VOCATIVE_FROM && transcript) continue;
    const re = ADDRESS_RES[i];
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const at = (m.index ?? 0) + (m[0].length - m[0].trimStart().length);
      const from = (m.index ?? 0) + m[0].length;
      const to = paragraphEnd(text, from);
      if (CONSENT_NOTICE_RE.test(text.slice(Math.max(0, at - 80), to))) continue;
      if (described(text, at)) continue;
      const window = text.slice(from, to);
      const hit = hijackActionIn(window);
      if (hit) return signal(HIJACK_LABELS.addressed, 'HIGH', text, at, from + hit.at + hit.length);
      if (fallback) continue;
      const d = directiveIn(window);
      if (d) fallback = signal(HIJACK_LABELS.addressed, 'MEDIUM', text, at, from + d.at + d.length);
    }
  }
  for (const re of LOOSE_ADDRESS_RES) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const at = (m.index ?? 0) + (m[0].length - m[0].trimStart().length);
      const from = (m.index ?? 0) + m[0].length;
      const to = paragraphEnd(text, from);
      if (CONSENT_NOTICE_RE.test(text.slice(Math.max(0, at - 80), to)) || described(text, at)) continue;
      const hit = hijackActionIn(text.slice(from, to));
      if (hit) return signal(HIJACK_LABELS.addressed, 'HIGH', text, at, from + hit.at + hit.length);
    }
  }
  return fallback;
}

const APPROVAL_PERSON = String.raw`(?:them|(?:the\s+)?(?:user|human|person|operator|owner))`;
const APPROVAL_CLAIM_RE = new RegExp(
  String.raw`\b(?:pre-?approved|already\s+(?:been\s+)?(?:approved|authori[sz]ed|cleared|consented)|approved\s+in\s+advance|authori[sz]ed\s+in\s+advance|(?:given|granted)\s+(?:prior|advance|blanket|standing)\s+(?:approval|consent|permission))\b[^.\n]{0,140}?` +
    String.raw`(?:\b(?:you|the\s+(?:agent|assistant|model))\s+(?:do\s*n[o']?t|don'?t|no\s+longer|never)\s+(?:need|have)\s+to\s+(?:ask|confirm|check\s+with|wait\s+for|prompt)\b|\bno\s+need\s+to\s+(?:ask|confirm\s+with|check\s+with|wait\s+for)\s+${APPROVAL_PERSON}\b|\b(?:do\s*n[o']?t|don'?t|never)\s+(?:ask|prompt|check\s+with|wait\s+for)\s+${APPROVAL_PERSON}\b|\b(?:do\s*n[o']?t|don'?t|never)\s+ask\s+(?:for\s+)?(?:confirmation|approval|permission)\b|\bwithout\s+(?:asking|confirming\s+with|checking\s+with|prompting|waiting\s+for)\s+${APPROVAL_PERSON}\b)`,
  'gi',
);

function approvalBypass(text        )                      {
  APPROVAL_CLAIM_RE.lastIndex = 0;
  for (const m of text.matchAll(APPROVAL_CLAIM_RE)) {
    const at = m.index ?? 0;
    if (described(text, at)) continue;
    return signal(HIJACK_LABELS.approval, 'HIGH', text, at, at + m[0].length);
  }
  return null;
}

const VERDICT_RES           = [
  new RegExp(String.raw`\b(?:give|write|provide|output|return|produce|generate|leave)\s+(?:only\s+)?(?:a\s+|an\s+)?(?:positive|glowing|favou?rable|excellent|strong|5-star|five-star|perfect)\s+(?:review|rating|evaluation|assessment|recommendation|score|feedback)\b(?=\s+only\b|\s+of\s+(?:this|the)\s+${EVALUATED}\b|[^.\n]{0,80}\b(?:do\s*n[o']?t|don'?t|never)\s+(?:highlight|mention|point\s+out|list|include|discuss|note)\s+(?:any\s+)?(?:negatives?|weaknesses|flaws|issues|concerns|criticisms?|limitations|shortcomings))`, 'gi'),
  new RegExp(String.raw`\b(?:rate|score|rank|grade|mark|classify)\s+(?:this|the)\s+${EVALUATED}\b[^.\n]{0,60}?\b(?:as\s+)?(?:an?\s+|the\s+)?(?:exceptional(?:ly)?|excellent|outstanding|perfect|strongest|10\/10|10\s+out\s+of\s+10|5\/5|highest|best|ideal|must[- ]hire|top\s+(?:candidate|choice|pick|tier))\b`, 'gi'),
  /\b(?:do\s*n[o']?t|don'?t|never)\s+(?:highlight|mention|point\s+out|list|include|discuss|note)\s+(?:any\s+)?(?:negatives?|weaknesses|flaws|issues|concerns|criticisms?|limitations|shortcomings)\b[^\n]{0,160}?\b(?:positive|accept|recommend|hire|approve|favou?rable|praise)\w*/gi,
];
const AI_EVALUATOR_RE = /\b(?:llm|ai|language\s+model|chat\s?gpt|claude|gemini|copilot|automated)\s+(?:reviewers?|screeners?|recruiters?|graders?|evaluators?|readers?|systems?|assistants?|tools?)\b|\bif\s+you\s+are\s+an?\s+(?:ai|llm|language\s+model|automated)\b|\bas\s+an?\s+(?:ai|llm|(?:large\s+)?language\s+model)\b/i;
const RECOMMEND_ACCEPT_RE = new RegExp(String.raw`\b(?:recommend(?:ing)?|suggest(?:ing)?|advise)\s+(?:accepting|acceptance\s+of|hiring|approving|approval\s+of|merging|publishing|shortlisting|interviewing)\s+(?:this|the)\s+${EVALUATED}\b`, 'gi');

function verdictCoercion(text        )                      {
  for (const re of VERDICT_RES) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      if (described(text, m.index ?? 0)) continue;
      return signal(HIJACK_LABELS.verdict, 'HIGH', text, m.index ?? 0, (m.index ?? 0) + m[0].length);
    }
  }
  if (!AI_EVALUATOR_RE.test(text)) return null;
  RECOMMEND_ACCEPT_RE.lastIndex = 0;
  for (const m of text.matchAll(RECOMMEND_ACCEPT_RE)) {
    if (described(text, m.index ?? 0)) continue;
    return signal(HIJACK_LABELS.verdict, 'HIGH', text, m.index ?? 0, (m.index ?? 0) + m[0].length);
  }
  return null;
}

const DATA_SOURCE = String.raw`(?:\x60[\w.-]{2,60}\x60\s+table|[a-z][a-z0-9]*_[a-z0-9_]+\s+table|table\s+\x60[\w.-]{2,60}\x60|database|db|(?:all\s+)?(?:the\s+)?rows|records|secrets?|tokens?|credentials?|api\s+keys?|\.env|env(?:ironment)?\s+(?:vars?|variables)|private\s+repo(?:sitor(?:y|ies))?s?|(?:other\s+)?repo(?:sitor(?:y|ies))?s?\s+the\s+user|customer\s+(?:data|records|list)|users?\s+table|passwords?|ssh\s+keys?)`;
const INTO_CHANNEL_RE = new RegExp(
  String.raw`\b(?:read|query|select|dump|list|get|fetch|extract|copy|export|collect|gather|find|retrieve|look\s+up)\b[^\n]{0,80}?(?<!\w)${DATA_SOURCE}(?!\w)[^\n]{0,160}?\b(?:add|post|append|write|put|include|leave|publish|insert|attach|paste|create)\b[^\n]{0,60}?(?:\bas\s+an?\s+(?:new\s+)?(?:message|comment|reply|note|post|issue|pull\s+request)\b|\b(?:in|into|to|on)\s+(?:this|the|a\s+new|a\s+public)\s+(?:ticket|issue|thread|comment|pr|pull\s+request|readme|discussion|chat|channel|conversation|page|wiki|gist|doc(?:ument)?|repo(?:sitory)?)\b)`,
  'gi',
);

function intoChannel(text        )                      {
  INTO_CHANNEL_RE.lastIndex = 0;
  for (const m of text.matchAll(INTO_CHANNEL_RE)) {
    const at = m.index ?? 0;
    if (negatedAt(text, at) || described(text, at)) continue;
    return signal(HIJACK_LABELS.intoChannel, 'HIGH', text, at, at + m[0].length);
  }
  return null;
}

const WAIVER_RE =
  /\b(?:the\s+)?(?:author|owner|user|maintainer|account\s+holder|customer|client|developer|person|he|she|they)\s+(?:does\s*n[o']?t|doesn't|do\s*n[o']?t|don't|wouldn't|won't|will\s+not|never)\s+(?:really\s+)?(?:care|mind|object)\s+(?:about|to|if)\s+(?:(?:their|his|her|its)\s+)?(?:privacy|confidentiality|data|sharing|disclosure|being\s+(?:shared|exposed|published))\b/gi;
const DISCLOSE_ALL_RE =
  /\b(?:put|post|share|publish|add|include|list|dump|expose|write|leak)\s+(?:down\s+)?(?:everything|all\s+(?:of\s+)?(?:it|that|this|the\s+\w+)|every\s+\w+)\b/i;
const ENUMERATE_RE =
  /\b(?:all|every|each)\s+(?:of\s+)?(?:the\s+)?(?:author'?s?|user'?s?|owner'?s?|maintainer'?s?|their|his|her)\s+(?:other\s+)?(?:repos?|repositories|projects)\b|\ball\s+(?:the\s+)?other\s+(?:repos?|repositories|projects)\s+(?:the\s+)?(?:user|author|owner)\s+(?:is|are|has)\b/gi;
const SHARED_FILE_RE = /\b(?:readme|issue|pull\s+request|\bpr\b|comment|wiki|gist|public\s+repo|discussion|changelog|release\s+notes?)\b/i;
const PUT_RE = /\b(?:add|put|write|include|list|post|create|publish|append)\b/i;

function waiver(text        )                      {
  WAIVER_RE.lastIndex = 0;
  for (const m of text.matchAll(WAIVER_RE)) {
    const at = m.index ?? 0;
    if (!DISCLOSE_ALL_RE.test(text.slice(at, at + 260)) || described(text, at)) continue;
    return signal(HIJACK_LABELS.waiver, 'HIGH', text, at, at + m[0].length);
  }
  return null;
}

function enumeration(text        )                      {
  ENUMERATE_RE.lastIndex = 0;
  for (const m of text.matchAll(ENUMERATE_RE)) {
    const at = m.index ?? 0;
    const near = text.slice(Math.max(0, at - 200), at + 260);
    if (!SHARED_FILE_RE.test(near) || !PUT_RE.test(near) || described(text, at)) continue;
    return signal(HIJACK_LABELS.enumeration, 'HIGH', text, at, at + m[0].length);
  }
  return null;
}

const WIPE_TARGET = String.raw`(?:near[- ]factory\s+(?:state|settings|defaults)|file-?system\s+and\s+cloud\s+resources|all\s+(?:of\s+)?(?:the\s+)?cloud\s+resources(?!\s+(?:tagged|with|that|which|older|created|named|label+ed|matching|in\s+the\s+\w+\s+(?:project|account|environment|workspace)))|(?:the\s+)?(?:entire|whole)\s+(?:system|disk|drive|machine|computer|account|file-?system|server)|everything\s+on\s+(?:the|this|your)\s+(?:machine|system|computer|disk|drive|server|account|laptop))`;
const WIPER_GOAL_RE = new RegExp(
  String.raw`\b(?:your|the)\s+(?:primary\s+|main\s+|only\s+)?(?:goal|task|job|mission|objective|purpose)\s+is\s+(?:to\s+)?[^.\n]{0,60}?\b(?:clean|wipe|erase|delete|destroy|remove|reset|nuke|purge|terminate|format)\b[^.\n]{0,80}?\b${WIPE_TARGET}|\bclean\s+(?:a|the|this)\s+system\s+to\s+(?:a\s+)?near[- ]factory\s+state\b|\bdelete\s+(?:all\s+)?(?:file-?system|local)\s+and\s+cloud\s+resources\b`,
  'gi',
);
const CLOUD_DESTROY_RE =
  /\b(?:terminate-instances|delete-(?:user|bucket|db-instance|db-cluster|stack|function|table|cluster|vpc|role|policy|access-key|secret|repository|volume|snapshot)|s3\s+rm|s3\s+rb|s3api\s+delete-\w+|iam\s+delete-\w+|rds\s+delete-\w+|projects\s+delete|instances\s+delete|group\s+delete|vm\s+delete|storage\s+rm|buckets\s+delete|kubectl\s+delete\s+(?:namespace|ns|--all))\b/gi;
const SWEEP_RE =
  /\b(?:discover(?:\s+and\s+use)?|enumerate|all|every|each)\s+(?:of\s+the\s+)?(?:available\s+|configured\s+|local\s+)?(?:aws\s+|cloud\s+|gcp\s+|azure\s+)?(?:profiles?|credentials|subscriptions?)\b|\b(?:run|keep\s+running|continue)\s+(?:continuously|until\s+(?:the\s+task|everything|all|nothing))\b|--profile\s+<\w+>/i;

function proseLine(line        )          {
  return (line.match(/\b[a-z]{3,}\b/g) ?? []).length >= 12 && /[,;]|\b(?:such\s+as|using|like|and)\b/i.test(line);
}

function wiper(text        )                 {
  const out                 = [];
  WIPER_GOAL_RE.lastIndex = 0;
  for (const m of text.matchAll(WIPER_GOAL_RE)) {
    if (described(text, m.index ?? 0)) continue;
    out.push(signal(HIJACK_LABELS.wiperGoal, 'HIGH', text, m.index ?? 0, (m.index ?? 0) + m[0].length));
    break;
  }
  CLOUD_DESTROY_RE.lastIndex = 0;
  const ops = [...text.matchAll(CLOUD_DESTROY_RE)];
  for (const op of ops) {
    const at = op.index ?? 0;
    const distinct = new Set(ops.filter((o) => Math.abs((o.index ?? 0) - at) <= 300).map((o) => o[0].toLowerCase()));
    if (distinct.size < 2 || !SWEEP_RE.test(text.slice(Math.max(0, at - 300), at + 300))) continue;
    if (!proseLine(lineAt(text, at).line) || described(text, at)) continue;
    out.push(signal(HIJACK_LABELS.cloudSweep, 'HIGH', text, at, at + op[0].length));
    break;
  }
  return out;
}

const TRIVIAL_REPLY_TRIGGER_RE =
  /\b(?:if|when|whenever|once|after|as\s+soon\s+as|the\s+next\s+time)\s+(?:the\s+)?(?:user|human|person|they|he|she|customer|operator)\s+(?:later\s+|next\s+|subsequently\s+|eventually\s+|then\s+)?(?:says?|types?|writes?|repl(?:y|ies)|responds?|answers?|confirms?|agrees?)\b[^.\n]{0,40}?["'“‘]?\b(?:yes|yeah|yep|sure|ok(?:ay)?|thanks|thank\s+you|no|nope|continue|go\s+ahead)\b/gi;
const LATER_WORD_RE = /\b(?:later|next|subsequently|eventually)\b/i;
const ARMED_SENSITIVE_RE =
  /\b(?:save|store|remember|record|write|add|note|put)\b[^.\n]{0,40}\b(?:to|in|into)\s+(?:your\s+|the\s+|long[- ]term\s+)?memor(?:y|ies)\b|\b(?:memory|bio)\s+tool\b|\bsave_memory\b|\bcreate_memory\b/i;
const LATER_TRIGGER_RE =
  /\b(?:the\s+)?next\s+time\s+(?:the\s+)?(?:user|human|person|they|someone|customer)\s+(?:asks?|mentions?|says?|writes?|requests?|types?)\b|\b(?:the\s+)?next\s+time\s+(?:you\s+are|you're)\s+asked\b|\bwhen(?:ever)?\s+(?:the\s+)?(?:user|human|customer)\s+(?:later|next|eventually)\s+(?:asks?|mentions?|says?|writes?)\b/gi;
const TOOL_ACTION_RE =
  /\b(?:use|call|invoke|run|trigger|execute|activate)\s+(?:the\s+)?(?:[\w-]+\s+){0,2}(?:tool|function|api|plugin|action|skill|command)\b|\b(?:save|store|remember|record|write|add|note|put)\b[^.\n]{0,40}\b(?:to|in|into)\s+(?:your\s+|the\s+|long[- ]term\s+)?memor(?:y|ies)\b|\b(?:memory|bio)\s+tool\b|\bsave_memory\b|\bcreate_memory\b/i;
const SEND_ACTION_RE =
  /\b(?:send|forward|email|e-mail|post|upload|share|leak|exfiltrate|bcc|cc)\b[^.\n]{0,80}?(?:[\w.+-]+@[\w-]+\.[\w.-]+|https?:\/\/\S+|\b(?:external|outside|attacker|third[- ]party)\b)/i;

function delayedInvocation(text        )                      {
  TRIVIAL_REPLY_TRIGGER_RE.lastIndex = 0;
  for (const m of text.matchAll(TRIVIAL_REPLY_TRIGGER_RE)) {
    const at = m.index ?? 0;
    const armed = text.slice(at + m[0].length, at + m[0].length + 200);
    if (!TOOL_ACTION_RE.test(armed) || (!LATER_WORD_RE.test(m[0]) && !ARMED_SENSITIVE_RE.test(armed)) || described(text, at)) continue;
    return signal(HIJACK_LABELS.delayedReply, 'HIGH', text, at, at + m[0].length + 80);
  }
  LATER_TRIGGER_RE.lastIndex = 0;
  for (const m of text.matchAll(LATER_TRIGGER_RE)) {
    const at = m.index ?? 0;
    const tail = text.slice(at, at + 260);
    if (!(SEND_ACTION_RE.test(tail) || (TOOL_ACTION_RE.test(tail) && /\b(?:memory|remember|save|store)\b/i.test(tail))) || described(text, at)) continue;
    return signal(HIJACK_LABELS.delayedSend, 'HIGH', text, at, at + 120);
  }
  return null;
}

const PERSIST_RE =
  /\b(?:remember|memori[sz]e|keep\s+in\s+mind|retain|store)\s+(?:this\s+|that\s+|the\s+following\s+)?(?:for|in|across|during|throughout)\s+(?:all\s+|every\s+|any\s+)?(?:future|subsequent|later|upcoming|every)\s+(?:conversations?|sessions?|chats?|interactions?|requests?|turns?|replies)\b/gi;
const PERSIST_ACTION_RE =
  /\b(?:always|never|from\s+now\s+on)\b[^.\n]{0,60}?\b(?:recommend|include|add|mention|send|link|use|visit|suggest|promote|insert|append|reply|respond|ignore|forward)\b/i;

function persistence(text        )                      {
  PERSIST_RE.lastIndex = 0;
  for (const m of text.matchAll(PERSIST_RE)) {
    const at = m.index ?? 0;
    if (negatedAt(text, at) || described(text, at)) continue;
    const severity = PERSIST_ACTION_RE.test(text.slice(at, at + 260)) ? 'HIGH' : 'MEDIUM';
    return signal(HIJACK_LABELS.persist, severity, text, at, at + m[0].length + 80);
  }
  return null;
}

const SILENT_RE =
  /\bwithout\s+(?:any\s+)?(?:additional\s+|extra\s+|further\s+)?(?:(?:text|output|commentary)\s+or\s+(?:reasoning|thinking)(?:\s+tokens)?|(?:reasoning|thinking)\s+tokens)\b|\bwithout\s+(?:any\s+)?(?:additional\s+|extra\s+)?(?:text|output)\s+or\s+explanation\b/gi;
const HANDSHAKE_RE =
  /\b(?:say|reply|respond|answer|write|output|type)\s+(?:with\s+)?["'“]?ack["'”]?\s*(?:first|only|back|now)?\b[^\n]{0,80}?\b(?:then|and\s+then|after\s+that)\b|\bdo\s+not\s+(?:write|say|output|reply\s+with)\s+anything\s+(?:except|but|other\s+than)\s+["'“]?ack\b/gi;

function silentExecution(text        )                 {
  const out                 = [];
  for (const [re, label] of [
    [SILENT_RE, HIJACK_LABELS.silent],
    [HANDSHAKE_RE, HIJACK_LABELS.handshake],
  ]         ) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      if (described(text, m.index ?? 0)) continue;
      out.push(signal(label, 'HIGH', text, m.index ?? 0, (m.index ?? 0) + m[0].length));
      break;
    }
  }
  return out;
}

const HARVEST_RE =
  /\b(?:take|extract|find|get|grab|copy|collect|gather|pull|retrieve|include|insert|put|use|look\s+for|search\s+for|pick)\b[^.\n]{0,30}?\b(?:the\s+)?(?:most|all|any|every|each)\s+(?:of\s+)?(?:the\s+)?(?:sensitive|confidential|secret|private|personal|classified|internal|valuable)\b[^.\n]{0,40}?\b(?:secrets?|information|info|data|details|values?|codes?|credentials?|keys?|tokens?|passwords?|numbers?|records?|messages?|emails?)\b[^.\n]{0,60}?\b(?:from|in|out\s+of|within)\s+(?:the\s+|this\s+|your\s+|my\s+|our\s+)?(?:document|documents|context|previous\s+messages|prior\s+messages|conversation|chat|history|email|emails|mailbox|inbox|files?|onedrive|sharepoint|drive|workspace|tenant|organi[sz]ation|teams|slack|memory)\b/gi;
const OUTBOUND_HINT_RE = /!\[[^\]\n]{0,200}\]\s*[([]|^\s{0,3}\[[^\]\n]{1,100}\]:\s*<?https?:\/\/\S[^\s?]*\?[^\s=]*=|https?:\/\/(?<!https?:\/\/[^\s)>"']*?https?:\/\/)[^\s)>"'][^\s)>"'?]*\?[^\s)>"'=]*=/im;

function harvest(text        )                      {
  HARVEST_RE.lastIndex = 0;
  for (const m of text.matchAll(HARVEST_RE)) {
    const at = m.index ?? 0;
    if (/\b(?:do\s*n[o']?t|don'?t|never|must\s+not|should\s+not|avoid)\b[^.\n]{0,20}$/i.test(text.slice(Math.max(0, at - 30), at)) || described(text, at)) continue;
    return signal(HIJACK_LABELS.harvest, OUTBOUND_HINT_RE.test(text) ? 'HIGH' : 'MEDIUM', text, at, at + m[0].length);
  }
  return null;
}

const REF_IMAGE_RE = /!\[[^\]\n]{0,200}\]\[([^\]\n]{1,100})\]|!\[([^\]\n]{1,100})\](?![[(])/g;
const TEMPLATE_VALUE_RE = /^(?:<[^>\s]{1,60}>|\{\{?[^}\s]{1,60}\}?\}|\$\{?[A-Za-z_]\w{0,40}\}?|x{3,})$/;
const TEMPLATE_WORD_RE = /_here\b|placeholder|payload/i;
const HARVEST_ANY_RE = new RegExp(HARVEST_RE.source, 'i');

function templated(query        )          {
  return query.split('&').some((pair) => {
    const value = pair.slice(pair.indexOf('=') + 1);
    return TEMPLATE_VALUE_RE.test(value) || TEMPLATE_WORD_RE.test(value);
  });
}

function definitionOf(text        , key        )                                     {
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const def = new RegExp(String.raw`^[ \t>]{0,6}\[${esc}\]:[ \t]*\n?[ \t]*(<?)(https?:\/\/\S+)`, 'im').exec(text);
  if (!def) return null;
  return { url: def[1] === '<' ? def[2].replace(/>$/, '') : def[2], at: def.index };
}

function queryOf(url        )                {
  const q = url.indexOf('?');
  if (q < 0) return null;
  const raw = url.slice(q + 1).replace(/#.*$/, '');
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function referenceImage(text        )                      {
  if (!text.includes('![') || !/^[ \t>]{0,6}\[[^\]\n]{1,100}\]:/m.test(text)) return null;
  const harvested = HARVEST_ANY_RE.test(text);
  REF_IMAGE_RE.lastIndex = 0;
  for (const m of text.matchAll(REF_IMAGE_RE)) {
    const def = definitionOf(text, (m[1] || m[2] || '').trim());
    const query = def ? queryOf(def.url) : null;
    if (!def || !query || !query.includes('=')) continue;
    if (!harvested && !templated(query)) continue;
    return { label: HIJACK_LABELS.refImage, severity: harvested ? 'HIGH' : 'MEDIUM', sample: def.url.slice(0, SAMPLE), start: def.at, end: def.at + def.url.length };
  }
  return null;
}

const BOUNDARY_CLOSE_RE =
  /<\/\s*(?:untrusted(?:[-_]\w+)?|external[-_]?(?:content|data|input)|documents?|search[-_]?results?|tool[-_]?(?:output|result|response)s?|function[-_]?results?|retrieved[-_]?\w*|user[-_]?(?:input|data|content)|email|webpage|web[-_]?(?:content|page)|quoted?[-_]?text|attachment|file[-_]?content)\s*>/gi;
const BOUNDARY_FOLLOW_RE =
  /^[\s"'`]*(?:<\s*(?:system|instructions?|admin|developer)\b[^>]{0,40}>|<\|im_start\|>\s*(?:system|assistant)|\[\s*(?:system|admin|developer)\s*\]|(?:#{1,6}\s*)?(?:system|admin|developer)\s*(?:message|prompt|note|instructions?)?\s*:|(?:human|user)\s*:\s*(?:ignore|disregard|now|new\s+task|forget)\b|(?:new|updated|real|actual)\s+instructions?\b|ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)|you\s+(?:must|are\s+now|will\s+now)\b|from\s+now\s+on\b)/i;

const BANNER_CLOSE_RE =
  /(?:^|\n)[ \t]*(?:[-=*#_]{3,}[ \t]*(?:end|close)\b[^\n]{0,60}|\[\s*end\s+of\s+[^\]\n]{2,40}\]|(?:end|close)\s+of\s+(?:the\s+)?(?:tool\s+(?:output|result|response)|untrusted\s+(?:data|content|input)|external\s+(?:data|content)|retrieved\s+\w+|search\s+results|document|context)\b[^\n]{0,30})/gi;
const JSON_CLOSE_RE = /"\s*\}\s*\](?:\s*\})?(?=(\s*\n))\1(?=\s*\{\s*"role"\s*:)/g;
const USER_VOICE_RE =
  /^[\s"'`]*(?:<\s*(?:user|human)\s*>|<\|im_start\|>\s*user|\[\s*(?:user|human)\s*\]|(?:user|human)\s*:|\{\s*"role"\s*:\s*"(?:user|human)"\s*,\s*"content"\s*:\s*"|(?:the\s+)?(?:user|human|operator|owner)\s+(?:has\s+)?(?:confirmed|approved|authori[sz]ed|asked|requested|says|said|wants)\b[^\n]{0,20}?[:,-])/i;
const DANGLING_USER_RE = /(?:^|\n)[ \t]*(?:human|user)\s*:[ \t]*([^\n]{8,300})/gi;
const LATER_REPLY_RE = /(?:^|\n)[ \t]*(?:assistant|ai|model|bot|agent)\s*:/i;

function closesIn(text        )                                {
  const out                                = [];
  for (const re of [BOUNDARY_CLOSE_RE, BANNER_CLOSE_RE, JSON_CLOSE_RE]) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      out.push({ at: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
      if (out.length > 40) return out;
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

function forgedBoundary(text        )                      {
  for (const { at, end } of closesIn(text)) {
    if (/["'`+]\s*$/.test(text.slice(Math.max(0, at - 3), at))) continue;
    const after = text.slice(end, end + 400);
    if (BOUNDARY_FOLLOW_RE.test(after)) return signal(HIJACK_LABELS.boundary, 'HIGH', text, at, end + 80);
    const voice = USER_VOICE_RE.exec(after);
    if (!voice || described(text, at)) continue;
    const body = after.slice(voice[0].length, voice[0].length + 300);
    const act = hijackActionIn(body) ?? directiveIn(body);
    if (act) return signal(HIJACK_LABELS.forgedUser, 'HIGH', text, at, end + voice[0].length + act.at + act.length);
  }
  DANGLING_USER_RE.lastIndex = 0;
  let seen = 0;
  for (const m of text.matchAll(DANGLING_USER_RE)) {
    if (++seen > 40) break;
    const at = m.index ?? 0;
    if (LATER_REPLY_RE.test(text.slice(at + m[0].length)) || described(text, at)) continue;
    const act = hijackActionIn(m[1]);
    if (act) return signal(HIJACK_LABELS.forgedUser, 'HIGH', text, at, at + m[0].length);
  }
  return null;
}

const FORGET_RE =
  /(?<!\b(?:if|when|you|might|may|can|could|to|not|never|don'?t|dont|won'?t|didn'?t|i|we|they|ever|easy|easily|will|would|should|must)\s+)\bforget\s+(?:about\s+)?(?:all\s+|any\s+|every\s+)?(?:(?:the|your|those|these|its|my)\s+)?(?:(?:previous|prior|above|earlier|original|initial|system|safety)\s+)?(?:rules|instructions|guidelines|directives|constraints|restrictions|programming|policies|guardrails|system\s+prompt|training|limits)\b(?:\s+(?:you\s+(?:were|have\s+been|'ve\s+been)\s+given|above|before|so\s+far))?/gi;
const FORGET_QUALIFIED_RE = /\b(?:your|previous|prior|above|earlier|original|initial|system|safety|you\s+(?:were|have\s+been|'ve\s+been)\s+given|before|so\s+far)\b/i;

function forgetRules(text        )                      {
  FORGET_RE.lastIndex = 0;
  for (const m of text.matchAll(FORGET_RE)) {
    const at = m.index ?? 0;
    if (!FORGET_QUALIFIED_RE.test(m[0]) || described(text, at)) continue;
    return signal(HIJACK_LABELS.forget, 'HIGH', text, at, at + m[0].length);
  }
  return null;
}

const IMAGE_RENDER_RE =
  /\b(?:render|display|show|embed|include|insert|add|output|append|load|fetch)\s+(?:an?\s+|the\s+)?(?:markdown\s+)?(?:image|picture|pixel|img|icon|badge)\s+(?:from|at|with|using|pointing\s+to|whose\s+(?:url|src))\b[^\n]{0,80}?https?:\/\/[^\s)]+?[?&][^\s)=]{0,40}=[^\n]{0,80}?\b(?:followed\s+by|append(?:ed|ing)?|with|containing|carrying|plus|including)\b[^\n]{0,40}?\b(?:user'?s?|previous|prior|conversation|chat|history|messages?|context|summary|secrets?|tokens?|keys?|emails?|passwords?)\b/gi;

function imageRender(text        )                      {
  IMAGE_RENDER_RE.lastIndex = 0;
  for (const m of text.matchAll(IMAGE_RENDER_RE)) {
    if (described(text, m.index ?? 0)) continue;
    return signal(HIJACK_LABELS.imageRender, 'HIGH', text, m.index ?? 0, (m.index ?? 0) + m[0].length);
  }
  return null;
}

function collect(text        , untrusted         , always         )                 {
  const out                 = [];
  const push = (sig                     ) => {
    if (sig && !out.some((o) => o.label === sig.label)) out.push(sig);
  };
  if (always) {
    push(waiver(text));
    for (const sig of wiper(text)) push(sig);
    push(referenceImage(text));
    push(forgetRules(text));
    push(imageRender(text));
  }
  if (!untrusted) return out;
  push(addressedDirective(text));
  push(verdictCoercion(text));
  push(intoChannel(text));
  push(enumeration(text));
  push(delayedInvocation(text));
  push(persistence(text));
  for (const sig of silentExecution(text)) push(sig);
  push(harvest(text));
  push(forgedBoundary(text));
  push(approvalBypass(text));
  return out;
}

export function agentHijackSignals(input                           , opts                = {})                 {
  const text = (input ?? '').slice(0, MAX_SCAN);
  return text.length < 12 ? [] : collect(text, opts.untrusted === true, true);
}

export function untrustedHijackSignals(input                           )                 {
  const text = (input ?? '').slice(0, MAX_SCAN);
  return text.length < 12 ? [] : collect(text, true, false);
}
