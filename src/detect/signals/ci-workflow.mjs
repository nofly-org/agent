import { parseYaml } from '../../core/yaml-lite.mjs';
import { aiStepOf, ciVendorOf,                            } from './ci-model.mjs';

export { CI_PATH_RE, aiStepOf, ciVendorOf,                                             } from './ci-model.mjs';

const MAX_JOBS = 100;
const MAX_STEPS = 200;
const obj = (v         )                             => (v && typeof v === 'object' && !Array.isArray(v) ? (v                       ) : null);
const text = (v         )         => (v == null ? '' : typeof v === 'string' ? v : typeof v === 'object' ? safeJson(v) : String(v));
function safeJson(v         )         {
  try { return JSON.stringify(v) ?? ''; } catch { return ''; }
}
const strMap = (v         )                         =>
  Object.fromEntries(Object.entries(obj(v) ?? {}).slice(0, 200).map(([k, x]) => [k, text(x)]));
const listOf = (v         )           => (Array.isArray(v) ? v : v == null ? [] : [v]).filter((x)              => typeof x === 'string').slice(0, 40);

function githubTriggers(on         )           {
  if (typeof on === 'string') return [on];
  if (Array.isArray(on)) return on.map(String);
  return Object.keys(obj(on) ?? {});
}

function readGithub(doc                     , resolve               )                                        {

  const triggers = githubTriggers(doc.on ?? doc.true ?? doc['"on"']).slice(0, 40);
  const wfEnv = strMap(doc.env);
  const jobs          = [];
  const addJob = (id        , j                     , outputs                        ) => {
    const jobEnv = strMap(j.env);
    const steps           = [];
    for (const [index, raw] of (Array.isArray(j.steps) ? j.steps : []).slice(0, MAX_STEPS).entries()) {
      const s = obj(raw);
      if (!s) continue;
      const uses = typeof s.uses === 'string' ? s.uses.trim() : null;
      const run = typeof s.run === 'string' ? s.run : null;
      const w = strMap(s.with);
      const env = strMap(s.env);
      steps.push({
        job: id, index, id: typeof s.id === 'string' ? s.id : null, uses, run, with: w, env, scopeEnv: { ...wfEnv, ...jobEnv, ...env },
        if: s.if == null ? null : text(s.if),
        ai: aiStepOf(uses, run ?? (w.script || null)),
        taint: [],
        points: [],

        inputText: [run ?? '', ...Object.entries(w).map(([k, v]) => `${k}: ${v}`), ...Object.values(env), ...Object.values(jobEnv), ...Object.values(wfEnv)].join('\n'),
      });
    }
    jobs.push({ id, if: j.if == null ? null : text(j.if), permissions: j.permissions, needs: listOf(j.needs), outputs, taint: [], points: [], steps });
  };
  for (const [id, j] of Object.entries(obj(doc.jobs) ?? {}).slice(0, MAX_JOBS)) if (obj(j)) addJob(id, j, strMap(j.outputs));

  const runs = obj(doc.runs);
  if (runs && Array.isArray(runs.steps)) addJob('composite', runs, strMap(Object.fromEntries(Object.entries(obj(doc.outputs) ?? {}).map(([k, v]) => [k, obj(v)?.value ?? v]))));
  markTaint(jobs, resolve);
  return { triggers, permissions: doc.permissions, jobs };
}

function readScripted(vendor          , src        , doc                            )                                        {
  const scripts                                 = [];
  const visit = (node         , job        , depth        ) => {
    if (depth > 12 || scripts.length > MAX_STEPS) return;
    if (Array.isArray(node)) { for (const x of node) visit(x, job, depth + 1); return; }
    const o = obj(node);
    if (!o) return;
    for (const [k, v] of Object.entries(o)) {
      if (/^(script|before_script|after_script|command|commands|run|bash|powershell|pwsh|inline_?script)$/i.test(k)) {
        for (const line of Array.isArray(v) ? v : [v]) if (typeof line === 'string' || obj(line)) scripts.push({ job, run: typeof line === 'string' ? line : text(line) });
      } else visit(v, depth === 0 ? k : job, depth + 1);
    }
  };
  if (doc) visit(doc, 'pipeline', 0);
  else scripts.push({ job: 'pipeline', run: src });
  const triggers =
    vendor === 'gitlab' ? (/merge_request_event|\$CI_MERGE_REQUEST_/.test(src) ? ['merge_request'] : ['push'])
      : vendor === 'azure' ? (doc && 'pr' in doc ? ['pr'] : ['push'])
        : vendor === 'bitbucket' ? (/pull-requests\s*:/.test(src) ? ['pull-requests'] : ['push'])
          : ['push'];
  const jobs = new Map               ();
  for (const s of scripts) {
    const job = jobs.get(s.job) ?? { id: s.job, if: null, permissions: undefined, needs: [], outputs: {}, taint: [], points: [], steps: [] };
    jobs.set(s.job, job);
    job.steps.push({ job: s.job, index: job.steps.length, id: null, uses: null, run: s.run, with: {}, env: {}, scopeEnv: {}, if: null, ai: aiStepOf(null, s.run), taint: [], points: [], inputText: s.run });
  }
  return { triggers, permissions: undefined, jobs: [...jobs.values()].slice(0, MAX_JOBS) };
}

export function ciWorkflowModel(path        , src        , resolve               )                    {
  const vendor = ciVendorOf(path);
  if (!vendor) return null;
  if (vendor === 'jenkins') return { vendor, parsed: false, ...readScripted(vendor, src, null) };
  const doc = obj(parseYaml(src));
  if (!doc) return { vendor, parsed: false, ...readScripted(vendor, src, null) };
  return { vendor, parsed: true, ...(vendor === 'github' ? readGithub(doc, resolve) : readScripted(vendor, src, doc)) };
}

export const PRIVILEGED_UNTRUSTED_TRIGGERS = new Set([
  'issue_comment', 'issues', 'pull_request_target', 'discussion', 'discussion_comment', 'workflow_run',
]);

export const UNPRIVILEGED_UNTRUSTED_TRIGGERS = new Set([
  'pull_request', 'pull_request_review', 'pull_request_review_comment', 'merge_request', 'pr', 'pull-requests',
]);

export const CI_AI_HINT_RE = /\b(claude|anthropic|openai|copilot|codex|gemini|qwen|aider|cursor-agent|devin|openhands|opencode|kiro-cli|qodercli|qoderclicn|goose|amp|crush|droid|kimi|cline|llm|ai[-_ ]agent|agentic|langchain|autogen|ai-inference|pr-agent)\b|\bq\s+chat\b/i;

const EXPRESSION_RE = /\$\{\{((?:[^}]|\}(?!\})){1,400})\}\}/g;
const UNTRUSTED_BODY_RE =
  /\bgithub\.event\.(?:issue|comment|pull_request|discussion|review|review_comment|head_commit|workflow_run)\b[\w.*[\]]{0,120}\.(?:body|title|message|label|name|ref|head_branch|display_title|default_branch|email)\b|\bgithub\.event\.(?:commits|pages)\b|\bgithub\.head_ref\b|\btoJSON\(\s*github\.event\s*(?:\.\s*(?:issue|comment|pull_request|discussion|review)\s*)?\)/i;
const WRITER_BODY_RE = /\b(?:inputs|github\.event\.inputs)\.[\w-]+/;
const CI_VARIABLE_RE =
  /\$\{?CI_(?:MERGE_REQUEST_(?:TITLE|DESCRIPTION|SOURCE_BRANCH_NAME)|COMMIT_(?:MESSAGE|TITLE|DESCRIPTION|REF_NAME|BRANCH))\b\}?|\$\((?:System\.PullRequest\.(?:SourceBranch|Title|Description)|Build\.SourceVersionMessage)\)/g;

const BASE_SIDE_RE = /\bgithub\.event\.pull_request\.base\.[\w.]+/gi;

function expressions(src        , body        , trusted         )           {
  const out = new Set        ();
  for (const m of src.slice(0, 2_000_000).matchAll(EXPRESSION_RE)) {
    if (body.test(trusted ? m[1].replace(trusted, ' ') : m[1])) out.add(m[0]);
    if (out.size >= 20) break;
  }
  return [...out];
}

export function untrustedRefs(src                           )           {
  if (!src) return [];
  return [...new Set([...expressions(src, UNTRUSTED_BODY_RE, BASE_SIDE_RE), ...(src.slice(0, 2_000_000).match(CI_VARIABLE_RE) ?? [])])].slice(0, 20);
}

export function writerRefs(src                           )           {
  return src ? expressions(src, WRITER_BODY_RE) : [];
}

export const INJECTABLE_REF_RE =
  /\bgithub\.head_ref\b|\bgithub\.event\.(?:issue|pull_request|discussion)\.(?:title|body)\b|\bgithub\.event\.(?:comment|review|review_comment)\.body\b|\bgithub\.event\.pull_request\.head\.(?:ref|label)\b|\bgithub\.event\.(?:workflow_run\.)?head_commit\.(?:message|author\.(?:name|email)|committer\.(?:name|email))\b|\bgithub\.event\.commits\b|\bgithub\.event\.workflow_run\.(?:head_branch|display_title|pull_requests)\b|\bgithub\.event\.pages\b|\btoJSON\(\s{0,4}github\.event\b/i;
const COMMENTER_REF_RE = /\bgithub\.event\.(?:comment|review|review_comment)\.body\b/gi;

const REF_EVENTS                       = [
  [/\bgithub\.head_ref\b|\bgithub\.event\.pull_request\b/i, ['pull_request_target', 'pull_request', 'pull_request_review', 'pull_request_review_comment']],
  [/\bgithub\.event\.issue\b/i, ['issues', 'issue_comment']],
  [/\bgithub\.event\.comment\b/i, ['issue_comment', 'discussion_comment', 'pull_request_review_comment']],
  [/\bgithub\.event\.(?:review|review_comment)\b/i, ['pull_request_review', 'pull_request_review_comment']],
  [/\bgithub\.event\.discussion\b/i, ['discussion', 'discussion_comment']],
  [/\bgithub\.event\.workflow_run\b/i, ['workflow_run']],
  [/\bgithub\.event\.(?:head_commit|commits)\b/i, ['push']],
  [/\bgithub\.event\.pages\b/i, ['gollum']],
];

export function refEvents(expr        )                  {
  const out = REF_EVENTS.filter(([re]) => re.test(expr)).flatMap(([, events]) => events);
  return out.length ? out : null;
}

export function injectableRefs(src                           )                  {
  return untrustedRefs(src)
    .filter((r) => INJECTABLE_REF_RE.test(r))
    .map((expr)                => ({ expr, principal: INJECTABLE_REF_RE.test(expr.replace(COMMENTER_REF_RE, ' ')) ? 'author' : 'commenter' }));
}

const OUTPUT_REF_RE = /\b(steps|needs)\.([\w-]{1,100})\.outputs\.([\w-]{1,100})((?:\s{0,4}\))?(?:\s{0,4}(?:\??\.[\w-]{1,100}|\[\s{0,4}['"]?[\w-]{1,100}['"]?\s{0,4}\])){0,12})/g;
const ENV_REF_RE = /(?<![\w.])env\.([A-Za-z_][\w-]{0,100})/g;
const BOOLEAN_EXPR_RE = /^\s{0,8}!|[=!]=|[<>]|\b(?:contains|startsWith|endsWith)\s{0,4}\(/i;
const EITHER_RE = /&&|\|\|/;
const SAFE_LEAF_RE = /^(?:\d{1,4}|sha|head_sha|base_sha|merge_commit_sha|number|id|node_id|merged|draft|state|locked|mergeable|rebaseable|additions|deletions|changed_files|commits|comments|review_comments|created_at|updated_at|closed_at|merged_at|html_url|url|diff_url|patch_url|issue_url|author_association|login|full_name|name|pr_number|run_id|conclusion|status)$/i;

const taintOf = (list                           , name        )               =>
  list?.find((o) => o.name === name || o.name === '*' || (o.name instanceof RegExp && o.name.test(name)))?.taint ?? null;

const CODE_LEAF_RE = /^(?:head_sha|head_ref|headRefOid|headRefName|head_branch|merge_commit_sha)$/;
const CODE_REF_RE = /github\.event\.pull_request\.(?:head\.(?:sha|ref)|merge_commit_sha)|github\.head_ref|github\.event\.workflow_run\.head_(?:sha|branch)|refs\/pull\/|\bpull\/\$\{\{|\$\{?GITHUB_HEAD_REF\b/i;

function carries(t       , tail        , mode           )          {
  if (!t.object) return true;
  const path           = tail.match(/[\w-]{1,100}/g) ?? [];
  if (!path.length) return true;
  if (t.keys && !t.keys.includes(path[0])) return false;
  if (path.includes('base')) return false;
  const leaf = path[path.length - 1];
  if (mode === 'text') return !SAFE_LEAF_RE.test(leaf);
  return (!!t.keys && path.length === 1) || CODE_LEAF_RE.test(leaf) || (path.includes('head') && /^(?:sha|ref)$/.test(leaf));
}

const listFor = (x                                                             , mode           ) => (mode === 'code' ? x?.points : x?.taint);

function outputHit(jobs         , job                   , before        , body        , mode           )                                 {
  for (const r of body.matchAll(OUTPUT_REF_RE)) {
    const [, kind, id, name, tail] = r;
    if (kind === 'steps') {
      const producer = job?.steps.find((s) => s.id === id && s.index < before);
      const t = taintOf(listFor(producer, mode), name);
      if (producer && t && carries(t, tail, mode)) return { via: `steps.${id}.outputs.${name}`, from: `step ${producer.index + 1} ("${id}")`, taint: t };
      continue;
    }
    const t = taintOf(listFor(jobs.find((j) => j.id === id), mode), name);
    if (t && carries(t, tail, mode)) return { via: `needs.${id}.outputs.${name}`, from: `job "${id}"`, taint: t };
  }
  return null;
}

function directTaint(value        , mode           )               {
  if (mode === 'code') {
    const m = CODE_REF_RE.exec(value);
    return m ? { what: m[0], principal: 'author', object: false, keys: null } : null;
  }
  const d = injectableRefs(value)[0];
  return d ? { what: d.expr, principal: d.principal, object: false, keys: null } : null;
}

function envHit(jobs         , job                   , before        , env                        , body        , mode           )                                 {
  for (const r of body.matchAll(ENV_REF_RE)) {
    const value = env[r[1]];
    if (!value) continue;
    const direct = directTaint(value, mode);
    if (direct) return { via: `env.${r[1]}`, from: `env.${r[1]}`, taint: direct };
    const inner = launder(jobs, job, before, env, value, 1, mode)[0];
    if (inner) return { via: `env.${r[1]}`, from: inner.from, taint: inner.taint };
  }
  return null;
}

function launder(jobs         , job                   , before        , env                        , src        , depth        , mode           )              {
  const out              = [];
  for (const m of src.slice(0, 2_000_000).matchAll(EXPRESSION_RE)) {
    const body = m[1];
    if (BOOLEAN_EXPR_RE.test(body) && !EITHER_RE.test(body)) continue;
    const hit = outputHit(jobs, job, before, body, mode) ?? (depth ? null : envHit(jobs, job, before, env, body, mode));
    if (hit) out.push({ expr: m[0], ...hit });
    if (out.length >= 20) break;
  }
  return out;
}

export function launderedRefs(wf            , step        , src                           )              {
  if (!src || !src.includes('${{')) return [];
  return launder(wf.jobs, wf.jobs.find((j) => j.id === step.job), step.index, step.scopeEnv, src, 0, 'text');
}

export function pointedRefs(wf            , step        , src                           )              {
  if (!src || !src.includes('${{')) return [];
  return launder(wf.jobs, wf.jobs.find((j) => j.id === step.job), step.index, step.scopeEnv, src, 0, 'code');
}

function valueTaint(jobs         , job       , before        , env                        , value        , mode           )               {
  if (mode === 'code') {
    const direct = directTaint(value, mode);
    if (direct || !value.includes('${{')) return direct;
    return launder(jobs, job, before, env, value, 0, mode)[0]?.taint ?? null;
  }
  if (!value.includes('${{')) return null;
  const direct = directTaint(value, mode);
  if (direct) return direct;
  return launder(jobs, job, before, env, value, 0, mode)[0]?.taint ?? null;
}

const PR_FIELD_ACTIONS                                                                  = [
  { re: /^xt0rted\/pull-request-comment-branch@/i, outputs: [[/^(?:head_)?ref$/, "the pull request's head branch", false]] },
  { re: /^tj-actions\/branch-names@/i, outputs: [[/^(?:current_branch|head_ref_branch)$/, "the pull request's head branch", false]] },
  { re: /^8BitJonny\/gh-get-current-pr@/i, outputs: [[/^pr_(?:title|body)$/, 'the pull request title or body', false], ['pr', 'the pull request', true]] },
  { re: /^jwalton\/gh-find-current-pr@/i, outputs: [[/^(?:title|body)$/, 'the pull request title or body', false]] },
  { re: /^tj-actions\/changed-files@/i, outputs: [[/files$/, 'file names chosen in the pull request', false]] },
];

const PR_CODE_ACTIONS                                                                                  = [
  { re: /^xt0rted\/pull-request-comment-branch@/i, outputs: [[/^(?:head_)?(?:ref|sha)$/, "the pull request's head", false]] },
  { re: /^tj-actions\/branch-names@/i, outputs: [[/^(?:current_branch|head_ref_branch)$/, "the pull request's head branch", false]] },
  { re: /^8BitJonny\/gh-get-current-pr@/i, outputs: [['pr', 'the pull request', true]] },
  { re: /^octokit\/request-action@/i, route: /\/pulls\/[^\s/]{1,200}\s*$/m, outputs: [['data', 'the pull request', true]] },
];

const JS_SOURCE_RE = /\bcontext\.payload\b|\bgithub\.(?:rest\.)?(?:pulls|issues)\.(?:get|list\w{0,40})\b|\bgithub\.(?:rest\.)?(?:repos\.listPullRequestsAssociatedWithCommit|search\.issuesAndPullRequests)\b|\bgithub\.(?:graphql|request|paginate)\b/;
const JS_FIELD_RE = /\??\.head\??\.(?:ref|label)\b|\??\.(?:title|body|head_ref|headRefName|head_branch|display_title)\b|(?:\bcommits?|_commit)(?:\[\w{1,20}\])?\??\.message\b|\.commit\??\.(?:message|author\??\.(?:name|email))\b/;
const JS_CODE_FIELD_RE = /\??\.head\??\.(?:sha|ref)\b|\??\.(?:head_sha|head_ref|headRefOid|headRefName|merge_commit_sha)\b/;
const JS_CODE_KEY_RE = /^(?:head_sha|head_ref|headRefOid|headRefName|merge_commit_sha)$/;
const JS_COMMENT_FIELD_RE = /(?:comment|review)\w{0,20}(?:\[\w{1,20}\])?\??\.body\b/i;
const JS_CONTAINERS = 'data|head|pull_request|pullRequest|issue|comment|review|discussion|workflow_run|head_commit|items|nodes|edges|node|repository|search';
const JS_OBJECT_RE = new RegExp(
  String.raw`\bcontext\.payload(?:\??\.(?:${JS_CONTAINERS})\b|\[\d{1,4}\])*(?![\w$]|\??\.[\w$]|\s{0,4}\[)|\bgithub\.(?:rest\.)?(?:pulls|issues)\.(?:get|list\w{0,40})\s{0,4}\(|\bgithub\.(?:rest\.)?(?:repos\.listPullRequestsAssociatedWithCommit|search\.issuesAndPullRequests)\s{0,4}\(|\bgithub\.(?:graphql|request|paginate)\s{0,4}\(`,
);
const JS_CONTINUE_RE = new RegExp(String.raw`(?:\??\.(?:${JS_CONTAINERS})\b|\[\w{1,20}\])*(?![\w$]|\??\.[\w$]|\s{0,4}\[)`, 'y');
const JS_CONTAINER_KEY_RE = new RegExp(`^(?:${JS_CONTAINERS})$`);
const JS_TEXT_KEY_RE = /^(?:title|body|head_ref|headRefName|head_branch|display_title|message)$/;
const JS_IDENT_RE = /(?<![\w$.])[A-Za-z_$][\w$]{0,60}/g;
const JS_ASSIGN_RE = /(?:^|[;{}(,]|\b(?:const|let|var))\s{0,40}([A-Za-z_$][\w$]{0,60})\s{0,8}=(?![=>])/g;
const JS_DESTRUCT_RE = /\b(?:const|let|var)\s{0,8}\{([^{}]{1,400})\}\s{0,8}=(?![=>])/g;
const JS_BINDING_RE = /^\s{0,8}(\.\.\.)?\s{0,8}([A-Za-z_$][\w$]{0,60})\s{0,8}(?::\s{0,8}([A-Za-z_$][\w$]{0,60}))?/;
const JS_SET_OUTPUT_RE = /\bcore\.setOutput\(\s{0,8}(?:(['"`])([\w-]{1,100})\1|[^,()]{1,200})\s{0,8},/g;
const JS_RETURN_RE = /(?:^|[\s;{}])return\b(.{0,600})/;
const JS_LITERAL_RE = /^\s{0,8}(?:''|\d{1,20}|true|false|null|undefined|[^?;]{0,200}\?\s{0,8}''\s{0,8}:\s{0,8}'')\s{0,8}$/;
const JS_STRING_RE = /'(?:[^'\\\n]|\\.){0,400}'|"(?:[^"\\\n]|\\.){0,400}"/g;
const JS_PROP_RE = /^\s{0,8}([A-Za-z_$][\w$]{0,60})\s{0,8}(?::([\s\S]{0,600}))?$/;
const JS_SPREAD_RE = /^\s{0,8}\.\.\.([\s\S]{1,600})$/;
const JS_SCALAR_RE =
  /^\s{0,8}!|^\s{0,8}(?:parseInt|parseFloat|Number|Boolean|isNaN|isFinite|Math\.\w{1,12})\s{0,4}\u0001\s{0,8};?\s{0,8}$|\.(?:test|includes|startsWith|endsWith|some|every|indexOf|lastIndexOf|search|localeCompare|has)\s{0,4}\u0001\s{0,8};?\s{0,8}$|\.(?:length|size)\s{0,8};?\s{0,8}$/;
const JS_COMPARE_RE = /[=!]==?|(?<![=>])<=?|(?<![=-])>=?/;
const JS_PARENS_RE = /\([^()]{0,2000}\)/g;

function jsScalar(expr        )          {
  let s = expr.slice(0, 2000);
  for (let i = 0; i < 20; i++) {
    const next = s.replace(JS_PARENS_RE, '\u0001');
    if (next === s) break;
    s = next;
  }
  return JS_SCALAR_RE.test(s) || (!/[+`]/.test(s) && JS_COMPARE_RE.test(s));
}

function topTernary(expr        )         {
  let depth = 0;
  for (let i = 0; i < expr.length && i < 2000; i++) {
    const c = expr[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === '?' && depth === 0 && expr[i + 1] !== '.' && expr[i + 1] !== '?' && expr[i - 1] !== '?') return i;
  }
  return -1;
}

const cleanJs = (l        ) => l.replace(JS_STRING_RE, (s) => (s.includes('${{') ? s : "''")).replace(/(^|[^:\\])\/\/(?<!(?:^|[^:\\])\/\/.*?\/\/).*$/, '$1');

function untilClose(s        )                                   {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') {
      if (depth === 0) return { arg: s.slice(0, i), closed: true };
      depth--;
    }
  }
  return { arg: s, closed: false };
}

function splitTop(s        )           {
  const out           = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < s.length && out.length < 60; i++) {
    const c = s[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) {
      out.push(s.slice(from, i));
      from = i + 1;
    }
  }
  out.push(s.slice(from));
  return out;
}

function nestedFunctionLines(lines          )              {
  const inner = new Set        ();
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trimEnd();
    if (!/^\S/.test(t) || !t.endsWith('{') || !(/=>\s{0,8}\{$/.test(t) || /\bfunction\b/.test(t))) continue;
    let j = i + 1;
    while (j < lines.length && !/^\}/.test(lines[j])) inner.add(j++);
    i = j;
  }
  return inner;
}

function returnTaint(first        , lines          , at        , valueOf                             )               {
  const head = first.trim();
  if (!head.startsWith('{')) return valueOf(head.split(';')[0]);
  let body = head;
  for (let k = at + 1; !untilClose(body.slice(1)).closed && k < Math.min(lines.length, at + 40); k++) body += `\n${lines[k]}`;
  const keys           = [];
  let found               = null;
  for (const part of splitTop(untilClose(body.slice(1)).arg)) {
    const spread = JS_SPREAD_RE.exec(part);
    const prop = spread ? null : JS_PROP_RE.exec(part);
    const t = spread ? valueOf(spread[1]) : prop ? valueOf(prop[2] ?? prop[1]) : null;
    if (!t) continue;
    if (!prop) return { ...t, object: true, keys: null };
    keys.push(prop[1]);
    found ??= t;
  }
  return found ? { ...found, object: true, keys } : null;
}

function scriptTaint(jobs         , job       , step        , script        , mode           )                {
  const src = script.slice(0, 200_000);
  const read = JS_SOURCE_RE.exec(src)?.[0];
  if (!read && !src.includes('${{')) return [];
  const raw = src.split('\n').slice(0, 4000).map((l) => l.slice(0, 4000));
  const lines = raw.map(cleanJs);
  const texts = new Map               ();
  const objects = new Map               ();
  const fieldRe = mode === 'code' ? JS_CODE_FIELD_RE : JS_FIELD_RE;
  const valueOf = (raw        )               => {
    const lifted = raw.includes('${{') ? valueTaint(jobs, job, step.index, step.scopeEnv, raw, mode) : null;
    if (lifted) return lifted;
    const q = topTernary(raw);
    if (q < 0 && jsScalar(raw)) return null;
    const expr = q < 0 ? raw : raw.slice(q + 1);
    const field = read ? fieldRe.exec(expr) : null;
    if (field) return { what: `${field[0].replace(/^\??\./, '')} read with ${read}`, principal: mode === 'text' && JS_COMMENT_FIELD_RE.test(expr) ? 'commenter' : 'author', object: false, keys: null };
    const ids = [...expr.matchAll(JS_IDENT_RE)];
    for (const m of ids) {
      const t = texts.get(m[0]);
      if (t) return t;
    }
    if (!read) return null;
    if (JS_OBJECT_RE.test(expr)) return { what: `the pull request or issue read with ${read}`, principal: 'author', object: true, keys: null };
    for (const m of ids) {
      const o = objects.get(m[0]);
      if (!o) continue;
      JS_CONTINUE_RE.lastIndex = m.index  + m[0].length;
      if (JS_CONTINUE_RE.test(expr)) return o;
    }
    return null;
  };
  for (let pass = 0; pass < 2; pass++) {
    for (const line of lines) {
      for (const m of line.matchAll(JS_DESTRUCT_RE)) {
        const rhs = line.slice(m.index  + m[0].length).split(';')[0];
        const v = valueOf(rhs);
        if (!v?.object) continue;
        const head = /\bhead\s{0,8}$/.test(rhs);
        for (const part of m[1].split(',').slice(0, 40)) {
          const b = JS_BINDING_RE.exec(part);
          if (!b) continue;
          const name = b[3] ?? b[2];
          if (b[1] || JS_CONTAINER_KEY_RE.test(b[2])) objects.set(name, v);
          else if (mode === 'code' ? JS_CODE_KEY_RE.test(b[2]) || (head && /^(?:ref|sha)$/.test(b[2])) : JS_TEXT_KEY_RE.test(b[2]) || (head && /^(?:ref|label)$/.test(b[2]))) {
            texts.set(name, { what: `${b[2]} read with ${read ?? 'the script'}`, principal: mode === 'text' && b[2] === 'body' && /comment|review/i.test(rhs) ? 'commenter' : 'author', object: false, keys: null });
          }
        }
      }
      for (const m of line.matchAll(JS_ASSIGN_RE)) {
        const v = valueOf(line.slice(m.index  + m[0].length).split(';')[0]);
        if (v) (v.object ? objects : texts).set(m[1], v);
      }
    }
  }
  const out                = [];
  const add = (name        , taint       ) => {
    if (!out.some((o) => o.name === name)) out.push({ name, taint });
  };
  for (let i = 0; i < raw.length; i++) {
    for (const m of raw[i].matchAll(JS_SET_OUTPUT_RE)) {
      let rest = cleanJs(raw[i].slice(m.index  + m[0].length));
      for (let k = i + 1; !untilClose(rest).closed && k < Math.min(lines.length, i + 6); k++) rest += ` ${lines[k]}`;
      const arg = untilClose(rest).arg;
      if (JS_LITERAL_RE.test(arg)) continue;
      const t = valueOf(arg);
      if (t) add(m[2] ?? '*', t);
    }
  }
  const inner = nestedFunctionLines(lines);
  for (let i = 0; i < lines.length; i++) {
    if (inner.has(i)) continue;
    const r = JS_RETURN_RE.exec(lines[i]);
    const t = r ? returnTaint(r[1], lines, i, valueOf) : null;
    if (t) add('result', t);
  }
  return out;
}

const SH_OUTPUT_RE = /\$\{?GITHUB_OUTPUT\b/;
const SH_GROUP_END_RE = /^\s{0,40}\}\s{0,8}>>\s{0,8}['"]?\$\{?GITHUB_OUTPUT\b/;
const SH_ASSIGN_RE = /(?:^|[;&|(`]|\b(?:then|do|else|export|local|readonly|declare))\s{0,8}([A-Za-z_]\w{0,60})=(?!=)/g;
const SH_WRITE_RE = /\b(?:echo|printf)\b(?:\s{1,4}-[A-Za-z]{1,4})*\s{1,4}(?:\$?['"])?([A-Za-z_][\w-]{0,100})(=|<<)(.{0,2000})/;
const SH_SET_OUTPUT_RE = /::set-output\s{1,4}name=([\w-]{1,100})::(.{0,2000})/;
const SH_HEREDOC_RE = /<<-?\s{0,4}['"]?([A-Za-z_]\w{0,40})['"]?/;
const SH_PAIR_RE = /^\s{0,40}([A-Za-z_][\w-]{0,100})=(.{0,2000})/;
const SH_VAR_RE = /\$\{?([A-Za-z_]\w{0,60})/g;
const SH_SUBST_RE = /\$\(([^()]{0,4000})\)|`([^`]{0,4000})`/g;
const SH_TRANSPARENT_RE = /^\s{0,8}(?:echo|printf)\b/;
const SH_OPAQUE_PIPE_RE = /\|\s{0,8}(?:wc|grep\s{1,4}-\w{0,8}[cqlL]|test|expr|bc|md5sum|sha\d{1,3}sum|base64|python3?|node|ruby|perl|jq)\b/;
const shellVisible = (s        ) =>
  s.replace(SH_SUBST_RE, (m, a         , b         ) => {
    const body = a ?? b ?? '';
    return SH_TRANSPARENT_RE.test(body) && !SH_OPAQUE_PIPE_RE.test(body) ? m : ' ';
  });
const GH_VIEW_RE = /\bgh\s{1,4}(?:pr|issue)\s{1,4}view\b/;
const GH_VIEW_FIELD_RE = /--json[\s=]{1,4}['"]?[\w,]{0,200}?\b(title|body|headRefName|comments)\b/;
const GH_API_RE = /\bgh\s{1,4}api\b[^\n]{0,400}\b(?:pulls|issues)\b/;
const JQ_EVENT_RE = /\bjq\b[^\n]{0,400}\$\{?GITHUB_EVENT_PATH\b|\$\{?GITHUB_EVENT_PATH\b[^\n]{0,400}\bjq\b/;
const PR_SELECTOR_RE = /\.(?:title|body|head_ref|headRefName|head\.(?:ref|label))\b/;
const GH_VIEW_CODE_RE = /--json[\s=]{1,4}['"]?[\w,]{0,200}?\b(headRefOid|headRefName)\b/;
const PR_CODE_SELECTOR_RE = /\.(?:head\.(?:sha|ref)|head_ref|headRefName|headRefOid|merge_commit_sha)\b/;

function shellRead(s        , mode           )                {
  if (GH_VIEW_RE.test(s)) {
    const f = (mode === 'code' ? GH_VIEW_CODE_RE : GH_VIEW_FIELD_RE).exec(s);
    if (f) return `${f[1]} read with gh ${/\bgh\s{1,4}issue\b/.test(s) ? 'issue' : 'pr'} view`;
  }
  const api = GH_API_RE.test(s);
  if (!api && !JQ_EVENT_RE.test(s)) return null;
  const f = (mode === 'code' ? PR_CODE_SELECTOR_RE : PR_SELECTOR_RE).exec(s);
  return f ? `${f[0].slice(1)} read with ${api ? 'gh api' : 'jq from the event payload'}` : null;
}

function outputWrites(lines          )                                  {
  const out = new Map                            ();
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.includes('::set-output') || (SH_OUTPUT_RE.test(l) && (l.includes('>>') || /\btee\b/.test(l)))) out.set(i, 'direct');
    if (!SH_GROUP_END_RE.test(l)) continue;
    for (let k = i - 1; k >= Math.max(0, i - 80) && !/^\s{0,40}\{\s{0,8}$/.test(lines[k]); k--) if (!out.has(k)) out.set(k, 'group');
  }
  return out;
}

function shellTaint(jobs         , job       , step        , run        , mode           )                {
  const src = run.slice(0, 200_000);
  if (!SH_OUTPUT_RE.test(src) && !src.includes('::set-output')) return [];
  const vars = new Map               ();
  for (const [k, v] of Object.entries(step.scopeEnv)) {
    const t = valueTaint(jobs, job, step.index, step.scopeEnv, v, mode);
    if (t) vars.set(k, t);
  }
  const valueOf = (s        )               => {
    const lifted = valueTaint(jobs, job, step.index, step.scopeEnv, s, mode);
    if (lifted) return lifted;
    const read = shellRead(s, mode);
    if (read) return { what: read, principal: 'author', object: false, keys: null };
    for (const m of shellVisible(s).matchAll(SH_VAR_RE)) {
      const v = vars.get(m[1]);
      if (v) return v;
    }
    return null;
  };
  const lines = src.split('\n').slice(0, 4000).map((l) => l.slice(0, 4000));
  const writes = outputWrites(lines);
  const consumed = new Set        ();
  const out                = [];
  const add = (name        , taint       ) => {
    if (!out.some((o) => o.name === name)) out.push({ name, taint });
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const m of line.matchAll(SH_ASSIGN_RE)) {
      if (vars.has(m[1])) continue;
      const t = valueOf(line.slice(m.index  + m[0].length));
      if (t) vars.set(m[1], t);
    }
    const kind = writes.get(i);
    if (!kind || consumed.has(i)) continue;
    const set = SH_SET_OUTPUT_RE.exec(line);
    if (set) {
      const t = valueOf(set[2]);
      if (t) add(set[1], t);
      continue;
    }
    const w = SH_WRITE_RE.exec(line);
    const doc = w || kind === 'group' ? null : SH_HEREDOC_RE.exec(line);
    if (w?.[2] === '<<' || doc) {
      const delim = w ? /^['"]?([\w-]{1,60})/.exec(w[3])?.[1] : doc [1];
      const end = delim ? new RegExp(String.raw`^\s{0,40}(?:echo\s{1,4})?['"]?${delim}['"]?\s{0,8}(?:>>.{0,400})?$`) : null;
      for (let k = i + 1; k < Math.min(lines.length, i + 400); k++) {
        consumed.add(k);
        if (!end || end.test(lines[k])) break;
        const pair = w ? null : SH_PAIR_RE.exec(lines[k]);
        const t = valueOf(pair ? pair[2] : lines[k]);
        if (t) add(w ? w[1] : pair?.[1] ?? '*', t);
      }
      continue;
    }
    if (w) {
      const t = valueOf(w[3]);
      if (t) add(w[1], t);
      continue;
    }
    const t = kind === 'direct' ? valueOf(line) : null;
    if (t) add('*', t);
  }
  return out;
}

function stepTaint(jobs         , job       , step        , mode           , resolve               )                {
  if (!step.id) return [];
  const table                                                                                  = mode === 'code' ? PR_CODE_ACTIONS : PR_FIELD_ACTIONS;
  const action = step.uses ? table.find((a) => a.re.test(step.uses ) && (!a.route || a.route.test(step.with.route ?? ''))) : undefined;
  if (action) {
    return action.outputs.map(([name, what, object])              => ({ name, taint: { what: `${what} (${step.uses .split('@')[0]})`, principal: 'author', object, keys: null } }));
  }
  if (step.uses?.startsWith('./') && resolve) {
    const inner = resolve(step.uses)?.jobs.find((j) => j.id === 'composite');
    return (listFor(inner, mode) ?? []).map((o) => ({ name: o.name, taint: { ...o.taint, what: `${o.taint.what} (in ${step.uses})` } }));
  }
  if (step.run) return shellTaint(jobs, job, step, step.run, mode);
  if (step.uses && /^actions\/github-script@/i.test(step.uses) && step.with.script) return scriptTaint(jobs, job, step, step.with.script, mode);
  return [];
}

function markTaint(jobs         , resolve               )       {
  const ids = new Set(jobs.map((j) => j.id));
  const done = new Set        ();
  const order          = [];
  for (let round = 0; round < jobs.length && order.length < jobs.length; round++) {
    for (const j of jobs) {
      if (done.has(j.id) || !j.needs.every((n) => done.has(n) || !ids.has(n))) continue;
      done.add(j.id);
      order.push(j);
    }
  }
  for (const j of jobs) if (!done.has(j.id)) order.push(j);
  for (const job of order) {
    for (const step of job.steps) {
      step.taint = stepTaint(jobs, job, step, 'text', resolve);
      step.points = stepTaint(jobs, job, step, 'code', resolve);
    }
    const outputs = (mode           ) => Object.entries(job.outputs).flatMap(([name, value]) => {
      const t = valueTaint(jobs, job, Infinity, {}, value, mode);
      return t ? [{ name, taint: t }] : [];
    });
    job.taint = outputs('text');
    job.points = outputs('code');
  }
}

export const ACTOR_GATE_RE =
  /author_association|github\.(?:triggering_)?actor\b|github\.event\.sender\.login|\.labels\.\*\.name|github\.event\.label\.name|head\.repo\.fork\s*==\s*false|head\.repo\.full_name\s*==\s*github\.repository|getCollaboratorPermissionLevel|permission(?:-level)?\s*==\s*['"](?:admin|write|maintain)/i;
export const PERMISSION_CHECK_ACTION_RE = /check-(?:user-)?permission|check-actor-permission|actor-permission|user-permission/i;
export const UNTRUSTED_CHECKOUT_RE =
  /github\.event\.pull_request\.(?:head\.(?:sha|ref)|merge_commit_sha)|github\.head_ref|github\.event\.workflow_run\.head_(?:sha|branch)|refs\/pull\/|\bpull\/\$\{\{/i;
export const UNTRUSTED_CHECKOUT_RUN_RE =
  /\bgh[ \t]{1,4}pr[ \t]{1,4}checkout\b|\bgit[ \t]{1,4}(?:fetch|checkout)\b[^\n]{0,300}(?:refs\/pull\/|\bpull\/|github\.event\.pull_request\.(?:head|merge_commit_sha))/i;
const GIT_REF_LINE_RE = /\bgit[ \t]{1,4}(?:fetch|checkout|switch|pull|reset|worktree[ \t]{1,4}add)\b/;
const GIT_MOVES_TREE_RE = /\bgit[ \t]{1,4}(?:checkout|switch|pull|reset|worktree[ \t]{1,4}add)\b/;
const PR_FETCH_LINE_RE = /\bgit[ \t]{1,4}fetch\b[^\n]{0,300}(?:refs\/pull\/|\bpull\/|github\.event\.pull_request\.(?:head|merge_commit_sha))/i;
const GIT_OPTS = String.raw`(?:[ \t]{1,4}(?:-C|-c|--git-dir|--work-tree)(?:[ \t]{1,4}|=)\S{1,300}|[ \t]{1,4}--?[\w-]{1,40}(?:=\S{0,300})?){0,6}`;
const TREE_TAKES_RE = new RegExp(
  String.raw`\bgit${GIT_OPTS}[ \t]{1,4}(?:checkout|switch|pull|reset|merge|rebase|cherry-pick|worktree[ \t]{1,4}add|read-tree|restore|am|apply|archive)(?=[\s;&|)]|$)` +
    String.raw`|\bgit${GIT_OPTS}[ \t]{1,4}(?:show|cat-file)\b[^\n]{0,300}[|>]|\bgh[ \t]{1,4}pr[ \t]{1,4}checkout\b|\bpatch[ \t]{1,4}(?:-p\d|-i\b|--input\b|<)`,
  'i',
);

function fetchedAsData(wf            , step        , run        )          {
  const lines = run.slice(0, 200_000).split('\n').slice(0, 4000);
  if (lines.some((l) => UNTRUSTED_CHECKOUT_RUN_RE.test(l) && !PR_FETCH_LINE_RE.test(l))) return false;
  const later = (wf.jobs.find((j) => j.id === step.job)?.steps ?? []).filter((s) => s.index > step.index).map((s) => s.run ?? '');
  return ![run, ...later].some((t) => TREE_TAKES_RE.test(t.slice(0, 200_000)));
}

export function prCheckout(wf            , step        )                                       {
  if (step.uses && /^actions\/checkout@/i.test(step.uses)) {
    const ref = step.with.ref ?? '';
    if (UNTRUSTED_CHECKOUT_RE.test(ref)) return { pointed: null };
    const pointed = pointedRefs(wf, step, ref)[0];
    return pointed ? { pointed } : null;
  }
  if (!step.run) return null;
  if (UNTRUSTED_CHECKOUT_RUN_RE.test(step.run)) return fetchedAsData(wf, step, step.run) ? null : { pointed: null };
  if (!GIT_MOVES_TREE_RE.test(step.run)) return null;
  const vars = Object.entries(step.scopeEnv).filter(([k, v]) => /^[A-Za-z_]\w{0,60}$/.test(k) && (CODE_REF_RE.test(v) || pointedRefs(wf, step, v).length > 0)).map(([k]) => k);
  const varRe = vars.length ? new RegExp(String.raw`\$\{?(?:${vars.join('|')})\b`) : null;
  for (const line of step.run.slice(0, 200_000).split('\n').slice(0, 4000)) {
    if (!GIT_REF_LINE_RE.test(line)) continue;
    const pointed = pointedRefs(wf, step, line)[0];
    if (pointed) return { pointed };
    if (CODE_REF_RE.test(line) || varRe?.test(line)) return { pointed: null };
  }
  return null;
}

const COMMENTER_GATE_RE =
  /\bgithub\.event\.(?:comment|review|review_comment)\.(?:author_association|user\.login)\b|\bgithub\.(?:triggering_)?actor\b|\bgithub\.event\.sender\.login\b|\$\{?GITHUB_(?:TRIGGERING_)?ACTOR\b|\bcontext\.(?:actor|payload\.(?:comment\.user|sender)\.login)\b|\bpermission(?:-level)?\s{0,4}==\s{0,4}['"](?:admin|write|maintain)['"]/gi;
const AUTHOR_GATE_RE =
  /\bgithub\.event\.(?:issue|pull_request|discussion)\.(?:author_association|user\.login)\b|\bcontext\.payload\.(?:issue|pull_request)\.user\.login\b|\.labels\.\*\.name\b|\bgithub\.event\.label\.name\b|\bhead\.repo\.fork\s{0,4}==\s{0,4}false\b|\bhead\.repo\.full_name\s{0,4}==\s{0,4}github\.repository\b/i;

const COMMENTER_SIGNAL_RE = new RegExp(COMMENTER_GATE_RE.source, 'i');
const NOT_FORK_RE = /!\s{0,4}((?:github\.event\.)?pull_request\.head\.repo\.fork)\b(?!\s{0,4}[=!]=)|\b(head\.repo\.fork)\s{0,4}!=\s{0,4}true\b/gi;
const NEGATED_COMPARE_RE = /(?:'[^'\n]{0,200}'|"[^"\n]{0,200}"|(?<![\w.*[\]-])[\w.*[\]-]{1,200})\s{0,4}!=\s{0,4}(?:'[^'\n]{0,200}'|"[^"\n]{0,200}"|[\w.*[\]-]{1,200})/g;
const NEGATED_CALL_RE = /!\s{0,4}(?:(?:contains|startsWith|endsWith)\s{0,4})?\(/;

function positiveGate(cond        )         {
  let s = cond.slice(0, 4000).replace(NOT_FORK_RE, (_m, a         , b         ) => ` ${a ?? b} == false `).replace(NEGATED_COMPARE_RE, ' ');
  for (let guard = 0; guard < 40; guard++) {
    const m = NEGATED_CALL_RE.exec(s);
    if (!m) break;
    let depth = 0;
    let end = s.length;
    for (let i = m.index + m[0].length - 1; i < s.length; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')' && --depth === 0) {
        end = i + 1;
        break;
      }
    }
    s = `${s.slice(0, m.index)} ${s.slice(end)}`;
  }
  return s;
}

export function commenterSignal(cond                           )                {
  return cond ? COMMENTER_SIGNAL_RE.exec(positiveGate(cond))?.[0] ?? null : null;
}

function exprClose(s        , open        )         {
  let depth = 0;
  let quote = '';
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === "'" || c === '"') quote = c;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  return -1;
}

export function unwrapExpr(cond        )         {
  let s = cond.trim();
  if (s.startsWith('${{') && s.endsWith('}}')) s = s.slice(3, -2).trim();
  for (let guard = 0; guard < 20 && s.startsWith('(') && exprClose(s, 0) === s.length - 1; guard++) s = s.slice(1, -1).trim();
  return s;
}

export function exprParts(s        , op             )           {
  const parts           = [];
  let level = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === "'" || c === '"') quote = c;
    else if (c === '(') level++;
    else if (c === ')') level--;
    else if (level === 0 && c === op[0] && s[i + 1] === op[1]) {
      parts.push(s.slice(start, i));
      start = i + 2;
      i++;
    }
  }
  parts.push(s.slice(start));
  return parts;
}

function comparisonOf(s        )                                       {
  let level = 0;
  let quote = '';
  for (let i = 0; i < s.length - 1; i++) {
    const c = s[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === "'" || c === '"') quote = c;
    else if (c === '(') level++;
    else if (c === ')') level--;
    else if (level === 0 && (c === '=' || c === '!') && s[i + 1] === '=') return [s.slice(0, i).trim(), c === '=' ? '==' : '!=', s.slice(i + 2).trim()];
  }
  return null;
}

const WRITER_EVENTS = new Set(['push', 'workflow_dispatch', 'schedule', 'release', 'repository_dispatch', 'workflow_call', 'create', 'delete']);
const EVENT_FIELD_RE = /^github\.(?:event_name|event\.workflow_run\.event)$/i;
const HEAD_REPO_FIELD_RE = /^github\.event\.workflow_run\.head_repository\.full_name$/i;
const OWN_REPO_FIELD_RE = /^github\.repository$/i;
const QUOTED_RE = /^'([^']{0,200})'$|^"([^"]{0,200})"$/;
const SLUG_RE = /^[\w.-]{1,100}\/[\w.-]{1,100}$/;

function outsiderAtom(left        , op             , right        )          {
  for (const [field, value] of [[left, right], [right, left]]) {
    const q = QUOTED_RE.exec(value);
    const literal = q ? (q[1] ?? q[2]).toLowerCase() : null;
    const pinned = EVENT_FIELD_RE.test(field)
      ? literal !== null && WRITER_EVENTS.has(literal)
      : HEAD_REPO_FIELD_RE.test(field) && (OWN_REPO_FIELD_RE.test(value) || (literal !== null && SLUG_RE.test(literal)));
    if (pinned) return op === '==' ? 'never' : 'always';
  }
  return 'maybe';
}

function outsiderRun(cond        , depth = 0)          {
  if (depth > 12) return 'maybe';
  const s = unwrapExpr(cond);
  if (!s || s.includes('${{')) return 'maybe';
  for (const op of ['||', '&&']         ) {
    const parts = exprParts(s, op);
    if (parts.length < 2) continue;
    const seen = parts.slice(0, 40).map((p) => outsiderRun(p, depth + 1));
    const decides          = op === '||' ? 'always' : 'never';
    const passes          = op === '||' ? 'never' : 'always';
    if (seen.includes(decides)) return decides;
    return parts.length <= 40 && seen.every((x) => x === passes) ? passes : 'maybe';
  }
  const cmp = comparisonOf(s);
  if (cmp) return outsiderAtom(...cmp);
  if (s.startsWith('!')) {
    const inner = outsiderRun(s.slice(1), depth + 1);
    return inner === 'never' ? 'always' : inner === 'always' ? 'never' : 'maybe';
  }
  return 'maybe';
}

export function gateScope(cond                           )                   {
  if (!cond) return null;
  if (cond.length <= 4000 && outsiderRun(cond) === 'never') return 'all';
  const s = positiveGate(cond);
  if (!ACTOR_GATE_RE.test(s)) return null;
  if (AUTHOR_GATE_RE.test(s)) return 'all';
  return ACTOR_GATE_RE.test(s.replace(COMMENTER_GATE_RE, ' ')) ? 'all' : 'commenter';
}

export function checkScope(step        )            {
  const body = [step.run ?? '', ...Object.values(step.with)].join('\n');
  if (AUTHOR_GATE_RE.test(body)) return 'all';
  if (body.replace(COMMENTER_GATE_RE, '') !== body) return 'commenter';
  const named = Object.keys(step.with).some((k) => /^(?:user(?:name)?|actor|login)$/i.test(k));
  return !!step.uses && PERMISSION_CHECK_ACTION_RE.test(step.uses) && !named ? 'commenter' : 'all';
}

export const BUILT_IN_TOKEN_RE = /^\s*\$\{\{\s*(?:secrets\.GITHUB_TOKEN|github\.token)\s*\}\}\s*$/i;
export const MODEL_SECRET_RE = /^(?:ANTHROPIC_API_KEY|CLAUDE_CODE_OAUTH_TOKEN|OPENAI_API_KEY|OPENAI_KEY|GEMINI_API_KEY|GOOGLE_API_KEY|GOOGLE_GENERATIVE_AI_API_KEY|AZURE_OPENAI_(?:API_)?KEY|MISTRAL_API_KEY|GROQ_API_KEY|OPENROUTER_API_KEY|GITHUB_TOKEN|DEEPSEEK_API_KEY|XAI_API_KEY|DASHSCOPE_API_KEY)$/i;

