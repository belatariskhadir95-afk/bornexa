// Données structurées (JSON-LD) des pages FR.
//
// Pourquoi : la plupart des pages n'ont qu'un seul bloc JSON-LD, écrit en néerlandais (FAQ, services, fil d'Ariane…).
// Il était recopié tel quel sur les pages /fr/ et sur les pages FR natives (borne-recharge-*) : Google y lisait une
// FAQ en néerlandais qui ne correspond pas à la FAQ affichée en français (audit du 15/12/2026, point C4).
//
// Ce module traduit, dans les blocs JSON-LD sans attribut data-lang, chaque texte NL qui est aussi affiché sur la
// page et dont la traduction FR est connue (data-fr, data-key + js/translations.js, data-alt-fr, blocs jumeaux
// id="…-nl" / id="…-fr" de même structure). Une question de FAQ qui reste en néerlandais est retirée de la version
// FR (Google demande que la FAQ balisée corresponde à la FAQ visible). Rien n'est inventé : seules des traductions
// déjà présentes sur le site sont utilisées.
import { parse } from 'parse5';

const SKIP_TAGS = new Set(['script', 'style', 'svg', 'noscript', 'template']);
const LEAF = new Set(['p', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'td', 'th', 'dt', 'dd', 'summary', 'button', 'figcaption', 'blockquote', 'label', 'caption', 'span', 'strong', 'a']);
const attr = (n, name) => { const a = n.attrs && n.attrs.find((x) => x.name === name); return a ? a.value : null; };
const kids = (n) => n.childNodes || [];

const decode = (s) => String(s)
  .replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(+d))
  .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
// texte brut (pour le JSON-LD) : balises retirées, entités décodées, espaces normalisés
export const plain = (s) => decode(String(s).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
// clé de comparaison tolérante (apostrophes et guillemets typographiques, casse, ponctuation finale)
const key = (s) => plain(s).replace(/[’‘]/g, "'").replace(/[“”«»]/g, '"').replace(/ /g, ' ')
  .toLowerCase().replace(/\s+/g, ' ').replace(/[\s.!?:;,]+$/, '').trim();

function textOf(n) {
  if (n.nodeName === '#text') return n.value;
  if (n.tagName && SKIP_TAGS.has(n.tagName)) return '';
  return kids(n).map(textOf).join('');
}

// paires NL → FR connues de la page (source NL, avant le pré-rendu FR)
function collectPairs(srcHtml, dictNl, dictFr) {
  const map = new Map();
  const add = (nl, fr) => {
    if (nl == null || fr == null) return;
    const k = key(nl);
    if (k.length < 3 || !plain(fr)) return;
    if (!map.has(k)) map.set(k, fr);
  };
  const doc = parse(srcHtml);
  const ids = new Map();
  (function walk(n) {
    if (n.tagName) {
      if (SKIP_TAGS.has(n.tagName)) return;
      const fr = attr(n, 'data-fr');
      if (fr !== null && fr !== '') add(attr(n, 'data-nl') ?? textOf(n), fr);
      const k = attr(n, 'data-key');
      if (k && dictFr && dictFr[k] != null) {
        add(textOf(n), String(dictFr[k]));
        if (dictNl && dictNl[k] != null) add(String(dictNl[k]), String(dictFr[k]));
      }
      const altFr = attr(n, 'data-alt-fr');
      if (altFr) add(attr(n, 'alt'), altFr);
      const id = attr(n, 'id');
      if (id) ids.set(id, n);
    }
    for (const c of kids(n)) walk(c);
    if (n.content) for (const c of kids(n.content)) walk(c);
  })(doc);

  // blocs jumeaux id="x-nl" / id="x-fr" : mêmes éléments dans le même ordre → paires par position
  const leaves = (root) => {
    const out = [];
    (function walk(n) {
      if (!n.tagName || SKIP_TAGS.has(n.tagName)) return;
      const hasLeafChild = (function any(m) { return kids(m).some((c) => c.tagName && !SKIP_TAGS.has(c.tagName) && (LEAF.has(c.tagName) || any(c))); })(n);
      if (n !== root && LEAF.has(n.tagName) && !hasLeafChild) { out.push(n); return; }
      for (const c of kids(n)) walk(c);
    })(root);
    return out;
  };
  for (const [id, nlNode] of ids) {
    if (!id.endsWith('-nl')) continue;
    const frNode = ids.get(id.slice(0, -3) + '-fr');
    if (!frNode) continue;
    const a = leaves(nlNode), b = leaves(frNode);
    if (a.length && a.length === b.length && a.every((x, i) => x.tagName === b[i].tagName)) {
      a.forEach((x, i) => add(textOf(x), textOf(b[i])));
    }
  }
  return { map, qa: collectFaq(doc, dictFr) };
}

// FAQ visible : question NL → { question FR, réponse FR }, à partir des conteneurs .faq-item / <details>.
// FR lu dans data-fr / data-key, ou dans le bloc jumeau FR (même rang) quand la FAQ est dupliquée en deux blocs.
const classes = (n) => (attr(n, 'class') || '').split(/\s+/);
function findFirst(n, pred) {
  for (const c of kids(n)) {
    if (!c.tagName || SKIP_TAGS.has(c.tagName)) continue;
    if (pred(c)) return c;
    const r = findFirst(c, pred);
    if (r) return r;
  }
  return null;
}
const Q_PREDS = [(n) => classes(n).includes('faq-question'), (n) => classes(n).includes('faq-q'), (n) => n.tagName === 'summary', (n) => n.tagName === 'dt', (n) => n.tagName === 'h3', (n) => n.tagName === 'h4'];
const A_PREDS = [(n) => classes(n).includes('faq-answer-inner'), (n) => classes(n).includes('faq-a'), (n) => classes(n).includes('faq-answer'), (n) => n.tagName === 'dd', (n) => n.tagName === 'p'];
const pick = (root, preds, not) => { for (const p of preds) { const r = findFirst(root, (n) => n !== not && p(n)); if (r) return r; } return null; };
function collectFaq(doc, dictFr) {
  const items = [];
  (function walk(n, blockLang) {
    if (!n.tagName && n.nodeName !== '#document') { return; }
    if (n.tagName && SKIP_TAGS.has(n.tagName)) return;
    let lang = blockLang;
    if (n.tagName) {
      const id = attr(n, 'id') || '';
      const lb = attr(n, 'data-lang-block');
      if (/-nl$/.test(id) || lb === 'nl') lang = 'nl';
      else if (/-fr$/.test(id) || lb === 'fr') lang = 'fr';
      if (classes(n).includes('faq-item') || n.tagName === 'details') {
        const q = pick(n, Q_PREDS);
        const a = q && pick(n, A_PREDS, q);
        if (q && a) items.push({ q, a, lang });
        return;
      }
    }
    for (const c of kids(n)) walk(c, lang);
  })(doc, null);
  const frOf = (n) => {
    const v = attr(n, 'data-fr');
    if (v) return v;
    const k = attr(n, 'data-key');
    if (k && dictFr && dictFr[k] != null) return String(dictFr[k]);
    // réponse dont le texte FR est porté par un enfant (ex. <dd><p data-fr>)
    const inner = findFirst(n, (c) => !!attr(c, 'data-fr'));
    return inner ? attr(inner, 'data-fr') : null;
  };
  const nlOf = (n) => attr(n, 'data-nl') || textOf(n);
  const qa = new Map();
  const set = (qNl, qFr, aFr) => { const k = key(qNl); if (k && qFr && aFr && !qa.has(k)) qa.set(k, { q: qFr, a: aFr }); };
  for (const it of items) if (it.lang === null || it.lang === 'nl') set(nlOf(it.q), frOf(it.q), frOf(it.a));
  const nl = items.filter((x) => x.lang === 'nl'), fr = items.filter((x) => x.lang === 'fr');
  if (nl.length && nl.length === fr.length) nl.forEach((x, i) => set(nlOf(x.q), textOf(fr[i].q), textOf(fr[i].a)));
  return qa;
}

const NL_W = new Set(['het', 'een', 'van', 'uw', 'wij', 'we', 'voor', 'met', 'niet', 'zijn', 'op', 'te', 'bij', 'naar', 'ook', 'dat', 'die', 'als', 'maar', 'nog', 'wordt', 'worden', 'kan', 'onze', 'ons', 'u', 'is', 'er', 'aan', 'hoe', 'wat', 'deze', 'dit', 'meer', 'geen', 'alle', 'uur', 'jaar', 'laadpaal', 'zonder', 'wanneer', 'waarom', 'ik', 'mijn', 'welke', 'moet']);
const FR_W = new Set(['le', 'la', 'les', 'des', 'du', 'un', 'une', 'et', 'pour', 'avec', 'votre', 'vos', 'nous', 'est', 'sont', 'dans', 'sur', 'pas', 'que', 'qui', 'au', 'aux', 'ce', 'cette', 'ces', 'vous', 'il', 'elle', 'plus', 'tout', 'tous', 'sans', 'par', 'se', 'borne', 'quand', 'pourquoi', 'comment', 'je', 'ma', 'mon', 'quel', 'quelle', 'faut']);
const PAGE_TYPES = new Set(['WebPage', 'AboutPage', 'ContactPage', 'CollectionPage', 'FAQPage', 'ItemPage', 'Article', 'BlogPosting', 'TechArticle', 'NewsArticle', 'HowTo']);
function looksNl(t) {
  const w = String(t || '').toLowerCase().match(/[a-zà-öø-ÿ']+/g) || [];
  const nl = w.filter((x) => NL_W.has(x)).length, fr = w.filter((x) => FR_W.has(x)).length;
  return nl >= 2 && nl > fr;
}

/**
 * @param {string} html     page FR (déjà pré-rendue)
 * @param {string} srcHtml  même page avant le pré-rendu (texte NL + attributs data-fr)
 * @returns {{ html: string, stats: { translated: number, droppedQuestions: number, droppedFaq: number } }}
 */
export function translateLdFr(html, srcHtml, dictNl, dictFr) {
  const stats = { translated: 0, droppedQuestions: 0, droppedFaq: 0 };
  if (!/application\/ld\+json/.test(html)) return { html, stats };
  let map = null, qa = null;
  const frTitle = plain((html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '');
  const frDesc = plain((html.match(/<meta name="description"[^>]*\bcontent="([^"]*)"/i) || [])[1] || '');
  const frH1 = plain((html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '');
  const out = html.replace(/(<script type="application\/ld\+json"(?![^>]*\bdata-lang=)[^>]*>)([\s\S]*?)(<\/script>)/g, (m, open, body, close) => {
    let data;
    try { data = JSON.parse(body); } catch { return m; }
    if (!map) ({ map, qa } = collectPairs(srcHtml, dictNl, dictFr));
    let changed = false;
    const tr = (s) => {
      const fr = map.get(key(s));
      if (fr == null) return s;
      const p = plain(fr);
      if (p !== s) { changed = true; stats.translated++; }
      return p;
    };
    // questions de FAQ : question + réponse FR visibles sur la page (la réponse balisée doit correspondre à l'affichée)
    (function faq(v) {
      if (Array.isArray(v)) return v.forEach(faq);
      if (!v || typeof v !== 'object') return;
      if ([].concat(v['@type'] || []).includes('Question') && typeof v.name === 'string') {
        const hit = qa.get(key(v.name));
        if (hit) {
          v.name = plain(hit.q);
          if (v.acceptedAnswer && typeof v.acceptedAnswer === 'object') v.acceptedAnswer.text = plain(hit.a);
          changed = true; stats.translated++;
          return;
        }
      }
      for (const x of Object.values(v)) if (x && typeof x === 'object') faq(x);
    })(data);
    (function walk(v) {
      if (Array.isArray(v)) { v.forEach((x, i) => { if (typeof x === 'string') v[i] = tr(x); else walk(x); }); return; }
      if (!v || typeof v !== 'object') return;
      for (const [k, x] of Object.entries(v)) {
        if (k.startsWith('@')) continue;
        if (k === 'inLanguage' && typeof x === 'string' && /^nl/i.test(x)) { v[k] = 'fr-BE'; changed = true; continue; }
        if (typeof x === 'string') v[k] = tr(x);
        else walk(x);
      }
    })(data);
    // nœuds « page » (WebPage, article, guide) restés en NL : titre = h1 FR affiché, description = meta description FR
    (function page(v) {
      if (Array.isArray(v)) return v.forEach(page);
      if (!v || typeof v !== 'object') return;
      if ([].concat(v['@type'] || []).some((x) => PAGE_TYPES.has(x))) {
        for (const k of ['name', 'headline', 'alternativeHeadline']) {
          if (typeof v[k] === 'string' && looksNl(v[k]) && (frH1 || frTitle)) { v[k] = k === 'name' && !/Article|Posting/.test([].concat(v['@type']).join()) ? (frTitle || frH1) : (frH1 || frTitle); changed = true; stats.translated++; }
        }
        if (typeof v.description === 'string' && looksNl(v.description) && frDesc) { v.description = frDesc; changed = true; stats.translated++; }
      }
      for (const x of Object.values(v)) if (x && typeof x === 'object') page(x);
    })(data);
    // FAQ : une question encore en néerlandais n'a pas sa place sur la page FR
    const pruneFaq = (node) => {
      if (!node || typeof node !== 'object') return node;
      const types = [].concat(node['@type'] || []);
      if (!types.includes('FAQPage') || !Array.isArray(node.mainEntity)) return node;
      const before = node.mainEntity.length;
      node.mainEntity = node.mainEntity.filter((q) => !(looksNl(q && q.name) || looksNl(q && q.acceptedAnswer && q.acceptedAnswer.text)));
      const dropped = before - node.mainEntity.length;
      if (dropped) { stats.droppedQuestions += dropped; changed = true; }
      return node.mainEntity.length ? node : null;
    };
    if (Array.isArray(data['@graph'])) {
      const before = data['@graph'].length;
      data['@graph'] = data['@graph'].map(pruneFaq).filter(Boolean);
      stats.droppedFaq += before - data['@graph'].length;
    } else if (Array.isArray(data)) {
      const before = data.length;
      data = data.map(pruneFaq).filter(Boolean);
      stats.droppedFaq += before - data.length;
      if (!data.length) return '';
    } else if (pruneFaq(data) === null) {
      stats.droppedFaq++;
      return '';
    }
    if (!changed) return m;
    const json = JSON.stringify(data, null, 2).replace(/<\//g, '<\\/').split(String.fromCharCode(0x2028)).join('\\u2028').split(String.fromCharCode(0x2029)).join('\\u2029');
    return `${open}\n${json}\n  ${close}`;
  });
  return { html: out, stats };
}
