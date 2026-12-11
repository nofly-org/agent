// GENERATED MIRROR of Dragox.Backend analysis/checks/text/regex-literals.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform grade a shell command identically.
           
                            
                                 
                
                 
                               
                                  
                                                        

                                                        

const SET_LIMIT = 64;
const LITERAL_MAX = 40;
const MIN_LITERAL = 3;
const MAX_CLAUSES = 8;

function parse(src        , unicode         )       {
  let i = 0;
  const fail = (why        )        => {
    throw new Error(`${why} at ${i}`);
  };
  const hex = (n        ) => {
    const h = src.slice(i, i + n);
    if (h.length !== n || !/^[0-9a-fA-F]+$/.test(h)) fail('bad hex escape');
    i += n;
    return parseInt(h, 16);
  };
  const escape = (inClass         )       => {
    i++;
    const c = src[i++];
    if (c === undefined) return fail('trailing backslash');
    if (c === 'b') return inClass ? { t: 'char', c: '\b' } : { t: 'zero' };
    if (c === 'B') return inClass ? fail('\\B in class') : { t: 'zero' };
    if ('dDwWsS'.includes(c)) return { t: 'any' };
    if (c === 'p' || c === 'P') return unicode ? fail('property escape') : fail('identity escape');
    if (c >= '1' && c <= '9') {
      if (inClass) return fail('octal in class');
      while (src[i] >= '0' && src[i] <= '9') i++;
      return { t: 'any' };
    }
    if (c === '0') return src[i] >= '0' && src[i] <= '9' ? fail('octal escape') : { t: 'char', c: '\0' };
    if (c === 'k') return fail('named reference');
    if (c === 'n') return { t: 'char', c: '\n' };
    if (c === 'r') return { t: 'char', c: '\r' };
    if (c === 't') return { t: 'char', c: '\t' };
    if (c === 'f') return { t: 'char', c: '\f' };
    if (c === 'v') return { t: 'char', c: '\v' };
    if (c === 'x') return { t: 'char', c: String.fromCharCode(hex(2)) };
    if (c === 'u') {
      if (unicode && src[i] === '{') return fail('code point escape');
      return { t: 'char', c: String.fromCharCode(hex(4)) };
    }
    if (c === 'c') {
      const l = src[i];
      if (!l || !/[A-Za-z]/.test(l)) return fail('control escape');
      i++;
      return { t: 'char', c: String.fromCharCode(l.charCodeAt(0) % 32) };
    }
    if (/[A-Za-z0-9]/.test(c)) return fail('identity escape');
    return { t: 'char', c };
  };
  const classAtom = ()                => {
    if (src[i] !== '\\') return src[i++];
    const e = escape(true);
    return e.t === 'char' ? e.c : null;
  };
  const charClass = ()       => {
    i++;
    const negated = src[i] === '^';
    if (negated) i++;
    const chars = new Set        ();
    let wide = negated;
    while (i < src.length && src[i] !== ']') {
      const a = classAtom();
      if (a === null) {
        wide = true;
        continue;
      }
      if (src[i] === '-' && src[i + 1] !== undefined && src[i + 1] !== ']') {
        i++;
        const b = classAtom();
        if (b === null) {
          wide = true;
          continue;
        }
        const lo = a.codePointAt(0) ;
        const hi = b.codePointAt(0) ;
        if (hi < lo) return fail('reversed range');
        if (hi - lo > SET_LIMIT) wide = true;
        else for (let k = lo; k <= hi; k++) chars.add(String.fromCodePoint(k));
      } else chars.add(a);
    }
    if (src[i] !== ']') return fail('unclosed class');
    i++;
    return wide ? { t: 'any' } : { t: 'set', chars: [...chars] };
  };
  const quantified = (atom      )       => {
    let min        ;
    let max        ;
    const c = src[i];
    if (c === '*') [min, max] = [0, Infinity];
    else if (c === '+') [min, max] = [1, Infinity];
    else if (c === '?') [min, max] = [0, 1];
    else if (c === '{') {
      const m = /^\{(\d+)(?:(,)(\d*))?\}/.exec(src.slice(i, i + 24));
      if (!m) return atom;
      min = Number(m[1]);
      max = m[2] ? (m[3] === '' ? Infinity : Number(m[3])) : min;
      i += m[0].length - 1;
    } else return atom;
    i++;
    if (src[i] === '?') i++;
    return quantified({ t: 'rep', min, max, child: atom });
  };
  const term = ()       => {
    const c = src[i];
    if (c === '(') {
      i++;
      let zero = false;
      if (src.startsWith('?:', i)) i += 2;
      else if (src.startsWith('?=', i) || src.startsWith('?!', i)) [zero, i] = [true, i + 2];
      else if (src.startsWith('?<=', i) || src.startsWith('?<!', i)) [zero, i] = [true, i + 3];
      else if (src.startsWith('?<', i)) {
        const end = src.indexOf('>', i);
        if (end < 0) return fail('unclosed group name');
        i = end + 1;
      } else if (src[i] === '?') return fail('unknown group');
      const inner = alternation();
      if (src[i] !== ')') return fail('unclosed group');
      i++;
      return zero ? { t: 'zero' } : inner;
    }
    if (c === '[') return charClass();
    if (c === '.') return i++, { t: 'any' };
    if (c === '^' || c === '$') return i++, { t: 'zero' };
    if (c === '\\') return escape(false);
    if (c === '*' || c === '+' || c === '?') return fail('nothing to repeat');
    i++;
    return { t: 'char', c };
  };
  const sequence = ()       => {
    const items         = [];
    while (i < src.length && src[i] !== '|' && src[i] !== ')') items.push(quantified(term()));
    return { t: 'seq', items };
  };
  const alternation = ()       => {
    const branches = [sequence()];
    while (src[i] === '|') {
      i++;
      branches.push(sequence());
    }
    return branches.length === 1 ? branches[0] : { t: 'alt', branches };
  };
  const root = alternation();
  if (i !== src.length) fail('unbalanced parenthesis');
  return root;
}

const isAscii = (s        ) => /^[\x00-\x7f]*$/.test(s);
const literalChar = (c        ) => isAscii(c) || /^\p{Lo}$/u.test(c);

function cross(a                 , b                 )                  {
  if (!a || !b || a.length * b.length > SET_LIMIT) return null;
  const out = new Set        ();
  for (const x of a) {
    for (const y of b) {
      const s = x + y;
      if (s.length > LITERAL_MAX) return null;
      out.add(s);
    }
  }
  return [...out];
}

const weight = (s        ) => s.length + 2 * (s.length - s.replace(/[^\x00-\x7f]/g, '').length);
const shortest = (clause          ) => Math.min(...clause.map(weight));
const asClause = (exact                 ) => (exact && exact.length && !exact.includes('') ? exact : null);
const bySelectivity = (a          , b          ) => shortest(b) - shortest(a) || a.length - b.length;

function info(n      )       {
  switch (n.t) {
    case 'char':
      return { exact: literalChar(n.c) ? [n.c.toLowerCase()] : null, cnf: [] };
    case 'set':
      return { exact: n.chars.every(literalChar) ? [...new Set(n.chars.map((c) => c.toLowerCase()))] : null, cnf: [] };
    case 'any':
      return { exact: null, cnf: [] };
    case 'zero':
      return { exact: [''], cnf: [] };
    case 'seq': {
      const cnf             = [];
      let run           = [''];
      let whole                  = [''];
      const flush = () => {
        const c = asClause(run);
        if (c) cnf.push(c);
      };
      for (const item of n.items) {
        const sub = info(item);
        cnf.push(...sub.cnf);
        whole = cross(whole, sub.exact);
        const next = cross(run, sub.exact);
        if (next) run = next;
        else {
          flush();
          run = sub.exact && sub.exact.length <= SET_LIMIT ? sub.exact : [''];
        }
      }
      flush();
      return { exact: whole, cnf };
    }
    case 'alt': {
      const subs = n.branches.map(info);
      let exact                  = [];
      for (const s of subs) exact = exact && s.exact ? [...exact, ...s.exact] : null;
      if (exact) exact = [...new Set(exact)];
      if (exact && exact.length > SET_LIMIT) exact = null;
      const clause = new Set        ();
      for (const s of subs) {
        const own = asClause(s.exact);
        const best = [...s.cnf, ...(own ? [own] : [])].sort(bySelectivity)[0];
        if (!best) return { exact, cnf: [] };
        for (const lit of best) clause.add(lit);
      }
      return { exact, cnf: [[...clause]] };
    }
    case 'rep': {
      const sub = info(n.child);
      let exact                  = null;
      if (sub.exact && n.max <= 3) {
        let acc                  = [''];
        const all = new Set        (n.min === 0 ? [''] : []);
        for (let k = 1; k <= n.max && acc; k++) {
          acc = cross(acc, sub.exact);
          if (acc && k >= n.min) for (const s of acc) all.add(s);
        }
        exact = acc && all.size <= SET_LIMIT ? [...all] : null;
      }
      if (n.min < 1) return { exact, cnf: [] };
      const own = asClause(sub.exact);
      return { exact, cnf: [...sub.cnf, ...(own ? [own] : [])] };
    }
  }
}

const REQUIRED = new WeakMap                    ();

export function requiredLiterals(re        )             {
  let req = REQUIRED.get(re);
  if (req) return req;
  try {
    if (re.flags.includes('v')) throw new Error('unicode sets');
    const { exact, cnf } = info(parse(re.source, re.flags.includes('u')));
    const own = asClause(exact);
    req = [...cnf, ...(own ? [own] : [])]
      .filter((c) => shortest(c) >= MIN_LITERAL)
      .sort(bySelectivity)
      .slice(0, MAX_CLAUSES);
  } catch {
    req = [];
  }
  REQUIRED.set(re, req);
  return req;
}

const GRAMS = new Map                    ();

const gram = (a        , b        , c        ) => Math.imul(Math.imul(a, 0x9e3779b1) ^ b, 0x85ebca6b) ^ Math.imul(c, 0xc2b2ae35);

function gramsOf(lit        )             {
  let g = GRAMS.get(lit);
  if (!g) {
    g = new Int32Array(Math.max(0, lit.length - 2));
    for (let k = 0; k + 2 < lit.length; k++) g[k] = gram(lit.charCodeAt(k), lit.charCodeAt(k + 1), lit.charCodeAt(k + 2));
    GRAMS.set(lit, g);
  }
  return g;
}

function gramBits(text        )                                     {
  let size = 1 << 14;
  while (size < text.length * 8 && size < 1 << 23) size <<= 1;
  const bits = new Uint8Array(size >>> 3);
  const mask = size - 1;
  for (let k = 0; k + 2 < text.length; k++) {
    const h = gram(text.charCodeAt(k), text.charCodeAt(k + 1), text.charCodeAt(k + 2)) & mask;
    bits[h >>> 3] |= 1 << (h & 7);
  }
  return { bits, mask };
}

                        
              
                    
                            
 

const GATED = new WeakMap                          ();
const BY_LITERAL = new Map                      ();
const BY_FIRST_GRAM = new Map                        ();
const UNGRAMMED                 = [];
const SHORT_TEXT = 4096;
let generation = 0;

function gatedLiteral(lit        )               {
  let g = BY_LITERAL.get(lit);
  if (!g) {
    g = { lit, grams: gramsOf(lit), clauses: [] };
    BY_LITERAL.set(lit, g);
    if (!g.grams.length) UNGRAMMED.push(g);
    else {
      const peers = BY_FIRST_GRAM.get(g.grams[0]);
      if (peers) peers.push(g);
      else BY_FIRST_GRAM.set(g.grams[0], [g]);
    }
  }
  return g;
}

function gatedLiterals(re        )                   {
  let gated = GATED.get(re);
  if (!gated) {
    gated = requiredLiterals(re).map((clause) => clause.map(gatedLiteral));
    for (const clause of gated) for (const g of clause) g.clauses.push(clause);
    GATED.set(re, gated);
    generation++;
  }
  return gated;
}

export function literalGate(lower        )                          {
  const text = lower.includes('ſ') ? lower.replaceAll('ſ', 's') : lower;
  const present = new Map                 ();
  const includes = (lit        ) => {
    let v = present.get(lit);
    if (v === undefined) {
      v = text.includes(lit);
      present.set(lit, v);
    }
    return v;
  };
  let clauseHolds                                     ;
  if (text.length <= SHORT_TEXT) {
    let lits = new Set              ();
    let clauses = new Set                ();
    let indexed = -1;
    const add = (g              ) => {
      if (lits.has(g)) return;
      lits.add(g);
      for (const c of g.clauses) clauses.add(c);
    };
    const has = (g              ) => lits.has(g) && includes(g.lit);
    clauseHolds = (clause) => {
      if (indexed !== generation) {
        lits = new Set();
        clauses = new Set();
        for (const g of UNGRAMMED) add(g);
        for (let k = 0; k + 2 < text.length; k++) {
          const hits = BY_FIRST_GRAM.get(gram(text.charCodeAt(k), text.charCodeAt(k + 1), text.charCodeAt(k + 2)));
          if (hits) for (const g of hits) add(g);
        }
        indexed = generation;
      }
      return clauses.has(clause) && clause.some(has);
    };
  } else {
    let index                                            = null;
    const has = ({ lit, grams }              ) => {
      const { bits, mask } = (index ??= gramBits(text));
      for (let k = 0; k < grams.length; k++) {
        const h = grams[k] & mask;
        if (!(bits[h >>> 3] & (1 << (h & 7)))) return false;
      }
      return includes(lit);
    };
    clauseHolds = (clause) => clause.some(has);
  }
  return (re) => gatedLiterals(re).every(clauseHolds);
}
