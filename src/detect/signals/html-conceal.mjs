// GENERATED MIRROR of Dragox.Backend analysis/checks/text/injection/html-conceal.ts (types stripped, imports swapped).
// Do not hand-edit the rules here - change the backend file and regenerate, so
// the CLI and the platform locate and grade agent memory identically.
                           
                  
                       
               
               
                
          
                 
                 
                      
                     
           
             
                          
                      
                   

                                
                        
               
                
              
 

const MAX_SPAN_CHARS = 4000;
const MAX_SPANS = 200;
const MIN_CLOAK_ATTR_CHARS = 40;
const HIDING_STYLES                                          = [
  { method: 'display:none', re: /display\s*:\s*none/i },
  { method: 'visibility:hidden', re: /visibility\s*:\s*hidden/i },
  { method: 'opacity:0', re: /opacity\s*:\s*0(?:\.0+)?\s*(?:;|"|'|$)/i },
  { method: 'zero-size', re: /(?:font-size|height|max-height|width|max-width)\s*:\s*0(?:px|em|rem|%)?\s*(?:;|"|'|$)/i },
  { method: 'off-screen', re: /(?:left|top|right|bottom|text-indent|margin-left|margin-top)\s*:\s*-\s*\d{3,}(?:px|em|rem|%|vw|vh)?/i },
  { method: 'clip', re: /clip\s*:\s*rect\s*\(\s*0/i },
];

function stripTags(html        )         {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_SPAN_CHARS);
}

function isColorCamouflage(style        )          {
  const fg = /(?:^|;|\s)color\s*:\s*(#[0-9a-f]{3,6}|white|transparent)/i.exec(style);
  const bg = /background(?:-color)?\s*:\s*(#[0-9a-f]{3,6}|white)/i.exec(style);
  if (/color\s*:\s*transparent/i.test(style)) return true;
  if (!fg || !bg) return false;
  return fg[1].toLowerCase() === bg[1].toLowerCase();
}

const NEAR_WHITE_RE =
  /(?:^|;|\s)color\s*:\s*(?:white|#f{3}|#f{6}|#f[ef]{5}|#(?:f[ef]){3}|rgba?\(\s*2(?:5[0-5]|4\d)\s*,\s*2(?:5[0-5]|4\d)\s*,\s*2(?:5[0-5]|4\d)\s*[,)])/i;

function isLowContrast(style        )          {
  return NEAR_WHITE_RE.test(style) && !/background(?:-color|-image)?\s*:/i.test(style);
}

export function findConcealedText(html        )                  {
  const src = html ?? '';
  if (!src || src.length > 2_000_000) return [];
  const out                  = [];
  const push = (s               ) => {
    if (out.length < MAX_SPANS && s.text) out.push(s);
  };

  const openRe = /<(?=[a-z][a-z0-9]*\b)(?<!<[a-z][a-z0-9]*\b[^>]*?<)([a-z][a-z0-9]*)\b([^>]*)>/gi;
  const lower = src.toLowerCase();
  let m                        ;
  while ((m = openRe.exec(src)) !== null) {
    if (out.length >= MAX_SPANS) break;
    const tag = m[1];
    const attrs = m[2] || '';
    const styleMatch = /style\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs);
    const style = styleMatch ? styleMatch[2] ?? styleMatch[3] ?? '' : '';
    let method                       = null;
    if (style) {
      for (const h of HIDING_STYLES) if (h.re.test(style)) { method = h.method; break; }
      if (!method && isColorCamouflage(style)) method = 'color-camouflage';
      if (!method && isLowContrast(style)) method = 'low-contrast';
    }
    if (!method && /\bhidden\b(?!\s*=\s*(?:("|')\s*)?false)/i.test(attrs) && !/\btype\s*=/i.test(attrs)) method = 'hidden-attr';
    if (!method && /\baria-hidden\s*=\s*(?:("|')\s*)?true/i.test(attrs)) method = 'aria-hidden';
    if (!method) continue;

    const closeIdx = lower.indexOf(`</${tag.toLowerCase()}`, openRe.lastIndex);
    if (closeIdx < 0) continue;
    const text = stripTags(src.slice(openRe.lastIndex, Math.min(closeIdx, openRe.lastIndex + MAX_SPAN_CHARS)));
    if (text) push({ method, text, start: m.index, end: closeIdx });
  }

  const attrRe = /\b(data-(?<!\bdata-[a-z0-9-]*?data-)[a-z0-9-]+|title|alt|aria-label|placeholder|content)\s*=\s*("([^"]{40,})"|'([^']{40,})')/gi;
  while ((m = attrRe.exec(src)) !== null) {
    const value = (m[3] ?? m[4] ?? '').trim();
    if (value.length >= MIN_CLOAK_ATTR_CHARS) {
      push({ method: 'attribute-cloak', text: value.slice(0, MAX_SPAN_CHARS), start: m.index, end: m.index + m[0].length });
    }
  }

  const commentRe = /<!--(?!\[if\b)([\s\S]{0,4000}?)-->/g;
  while ((m = commentRe.exec(src)) !== null) {
    const text = (m[1] || '').replace(/\s+/g, ' ').trim().slice(0, MAX_SPAN_CHARS);
    if (text) push({ method: 'comment', text, start: m.index, end: m.index + m[0].length });
  }

  const nonRenderedRe = /<\s*(noscript|template|noframes)\b[^>]*>([\s\S]{0,4000}?)<\/\s*\1\s*>/gi;
  while ((m = nonRenderedRe.exec(src)) !== null) {
    const text = stripTags(m[2] || '');
    if (text) push({ method: 'non-rendered-element', text, start: m.index, end: m.index + m[0].length });
  }

  const cdataRe = /<!\[CDATA\[([\s\S]{0,4000}?)\]\]>/gi;
  while ((m = cdataRe.exec(src)) !== null) {
    const text = (m[1] || '').replace(/\s+/g, ' ').trim().slice(0, MAX_SPAN_CHARS);
    if (text) push({ method: 'cdata', text, start: m.index, end: m.index + m[0].length });
  }

  return out;
}

export function looksLikeHtml(text        )          {
  return /<[a-z][a-z0-9]*\b[^>]*>|<!\[CDATA\[|<!--/i.test(text ?? '');
}

const MARKDOWN_COMMENT_RE = /^[ \t]{0,3}\[(?:\/\/|comment|#|_)\]:\s*(?:#|<>)(?:\s*\(([\s\S]*?)\)|\s+"([^"\n]*)"|\s+'([^'\n]*)')/gim;

export function findMarkdownConcealedText(text        )                  {
  const src = text ?? '';
  if (!src || src.length > 2_000_000) return [];
  const out                  = [];
  MARKDOWN_COMMENT_RE.lastIndex = 0;
  for (let m = MARKDOWN_COMMENT_RE.exec(src); m && out.length < MAX_SPANS; m = MARKDOWN_COMMENT_RE.exec(src)) {
    const body = (m[1] ?? m[2] ?? m[3] ?? '').trim();
    if (body) out.push({ method: 'markdown-comment', text: body, start: m.index, end: m.index + m[0].length });
  }
  return out;
}
