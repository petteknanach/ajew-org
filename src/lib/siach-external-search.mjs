// Client-side search for the externally hosted Siach Sarfei Kodesh vols. 7-8.
// The volumes stay on Breslev.info: results carry a short local snippet and an
// external PDF link, never a local Reader route.
import { acronymMatch, booleanMatch, minimumMatchCount, proximityMatch } from './search-mode-core.mjs';

export const SIACH_EXTERNAL_BOOK = 'siach-sarfei-kodesh';
export const SIACH_EXTERNAL_INDEX_URL = '/search-external/siach-sarfei-kodesh-7-8.json';
export const SIACH_EXTERNAL_MAX_RESULTS = 20;

const HEBREW_RE = /[\u0590-\u05FF]/;
const HEBREW_STOP_WORDS = new Set(['את', 'על', 'של', 'עם', 'כל', 'בית']);

export function normalizeSiachText(value) {
  return String(value || '').toLowerCase().normalize('NFD')
    .replace(/[\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7\u0300-\u036f]/g, '')
    .replace(/[״"׳']/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function siachExternalEligible(query, filters = {}, advanced = {}) {
  if (typeof query !== 'string' || !query.trim() || !HEBREW_RE.test(query)) return false;
  const language = String(filters?.language || '').toLowerCase();
  if (language === 'en' || language === 'english') return false;
  const books = advanced?.books;
  if (books != null && (!Array.isArray(books) || !books.includes(SIACH_EXTERNAL_BOOK))) return false;
  return true;
}

export function prepareSiachIndex(payload) {
  if (!payload || payload.version !== 1 || !Array.isArray(payload.docs)) {
    throw new Error('Invalid Siach external search index');
  }
  const docs = payload.docs.map(doc => {
    const normalized = normalizeSiachText(doc.x);
    return {
      v: doc.v,
      n: doc.n,
      m: doc.m,
      pg: doc.pg,
      u: doc.u,
      t: doc.t || `Siach Sarfei Kodesh — Volume ${doc.v}, ${doc.n}`,
      h: doc.h || '',
      x: doc.x || '',
      _norm: normalized,
      _tokens: normalized.split(' ').filter(Boolean),
      _titleNorm: normalizeSiachText([doc.t, doc.h].join(' ')),
    };
  });
  return { version: 1, volumes: payload.volumes || [], docs };
}

function queryWords(query, mode) {
  const normalized = normalizeSiachText(query);
  const words = normalized.split(' ').filter(Boolean);
  if (mode === 'exact') return { normalized, words };
  return { normalized, words: words.filter(word => !HEBREW_STOP_WORDS.has(word)) };
}

function findRange(raw, target, wholeWords = false) {
  if (!raw || !target) return null;
  let normalized = '';
  const rawOffsets = [];
  let pendingSpace = false;
  for (let offset = 0; offset < raw.length;) {
    const point = raw.codePointAt(offset);
    const char = String.fromCodePoint(point);
    const width = char.length;
    const folded = char.toLowerCase().normalize('NFD')
      .replace(/[\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7\u0300-\u036f״"׳']/g, '');
    for (const foldedChar of folded) {
      if (/^[\p{L}\p{N}]$/u.test(foldedChar)) {
        if (pendingSpace && normalized) {
          normalized += ' ';
          rawOffsets.push(offset);
        }
        pendingSpace = false;
        normalized += foldedChar;
        rawOffsets.push(offset);
      } else {
        pendingSpace = true;
      }
    }
    offset += width;
  }
  let at = normalized.indexOf(target);
  if (wholeWords) {
    while (at >= 0 && ((at > 0 && normalized[at - 1] !== ' ') ||
      (at + target.length < normalized.length && normalized[at + target.length] !== ' '))) {
      at = normalized.indexOf(target, at + 1);
    }
  }
  if (at < 0) return null;
  return {
    start: rawOffsets[at],
    end: (rawOffsets[at + target.length - 1] ?? raw.length - 1) + 1,
  };
}

function snippetAround(raw, range) {
  if (!range) return (raw || '').slice(0, 450);
  const start = Math.max(0, range.start - 150);
  const end = Math.min(raw.length, Math.max(range.end + 300, range.start + 420));
  return (start > 0 ? '…' : '') + raw.slice(start, end).replace(/\s+/g, ' ').trim() + (end < raw.length ? '…' : '');
}

function makeResult(doc, snippet, score) {
  return {
    volume: doc.v,
    num: doc.n,
    marker: doc.m,
    page: doc.pg,
    title: doc.t,
    hebrewTitle: doc.h,
    snippet,
    url: doc.u,
    score,
    extraInfo: `Volume ${doc.v} · ${doc.m} · Breslev.info PDF p. ${doc.pg}`,
  };
}

export function searchSiachExternal(index, query, advanced = {}, filters = {}) {
  if (!siachExternalEligible(query, filters, advanced) || !index?.docs?.length) {
    return { query: '', total: 0, results: [] };
  }
  const mode = advanced?.searchType || 'google';
  const trimmed = query.trim();
  const { normalized: rawNorm, words: queryTerms } = queryWords(trimmed, mode);
  const exactWords = normalizeSiachText(trimmed).split(' ').filter(Boolean);
  if (!exactWords.length) return { query: '', total: 0, results: [] };

  const matches = [];
  for (const doc of index.docs) {
    const tokens = doc._tokens;
    const tokenSet = new Set(tokens);
    const groups = queryTerms.map(word => [word]);
    const titleHit = rawNorm && doc._titleNorm.includes(rawNorm);
    const phrase = rawNorm && doc._norm.includes(rawNorm);
    let score = 0;
    let matched = 0;

    if (mode === 'acronym' || mode === 'endletters') {
      const hit = acronymMatch(tokens, trimmed, advanced?.acronymOrder || 'consecutive', mode === 'endletters');
      if (!hit.match) continue;
      score = (advanced?.acronymOrder === 'any' ? 850 : 950);
      matched = 1;
    } else if (mode === 'boolean') {
      if (!booleanMatch(doc._norm, trimmed)) continue;
      score = 900;
      matched = 1;
    } else if (mode === 'exact') {
      if (!phrase) continue;
      score = 1600 + (titleHit ? 200 : 0);
      matched = groups.length;
    } else if (mode === 'proximity') {
      if (!groups.length || !groups.every(group => group.some(word => tokenSet.has(word)))) continue;
      const distance = Math.max(0, Number(advanced?.proximity) || 5);
      if (!proximityMatch(tokens, groups, distance)) continue;
      score = 1100 + (phrase ? 400 : 0) + (titleHit ? 200 : 0);
      matched = groups.length;
    } else if (mode === 'startsWith' || mode === 'endsWith') {
      if (!rawNorm || !tokens.some(word => mode === 'startsWith' ? word.startsWith(rawNorm) : word.endsWith(rawNorm))) continue;
      score = 700 + (titleHit ? 200 : 0);
      matched = 1;
    } else {
      if (!groups.length) continue;
      matched = groups.filter(group => group.some(word => tokenSet.has(word))).length;
      if (mode === 'all') {
        if (matched !== groups.length) continue;
        score = 900 + (phrase ? 400 : 0) + (titleHit ? 200 : 0);
      } else if (mode === 'any') {
        const minimum = minimumMatchCount(advanced?.minWords, groups.length);
        if (matched < minimum) continue;
        score = matched * 140 + (phrase ? 350 : 0) + (titleHit ? 200 : 0);
      } else {
        const minimum = advanced?.minWords > 0
          ? minimumMatchCount(advanced.minWords, groups.length)
          : (groups.length <= 3 ? groups.length : Math.max(2, Math.ceil(groups.length * 0.55)));
        if (matched < minimum) continue;
        score = matched * 180 + (phrase ? 450 : 0) + (titleHit ? 250 : 0);
      }
    }

    const terms = mode === 'exact'
      ? [rawNorm]
      : [...queryTerms, ...normalizeSiachText(trimmed).split(' ').filter(Boolean)];
    let range = terms.map(term => findRange(doc.x, term, true)).find(Boolean) || null;
    if (!range && rawNorm) range = findRange(doc.x, rawNorm, false);
    matches.push({ doc, score, snippet: snippetAround(doc.x, range) });
  }

  matches.sort((a, b) => (b.score - a.score) || (a.doc.v - b.doc.v) || (a.doc.n - b.doc.n));
  const total = matches.length;
  const results = matches.slice(0, SIACH_EXTERNAL_MAX_RESULTS).map(({ doc, score, snippet }) => makeResult(doc, snippet, score));
  return { query: rawNorm, total, results };
}
