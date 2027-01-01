import { lstatSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const numericReader = /^\/reader\/[^/]+\/\d+\/[^/]+\/?$/;
const defaultPublicDir = fileURLToPath(new URL('../../public/', import.meta.url));
const buildResolvers = new Map();
const formats = ['index.html', 'index.txt', 'index.md', 'index.json'];
const digestPattern = /^[a-f0-9]{64}$/;

/** Pass only for a current V20 Reader route, with the independently pinned projection digest. */
export function lh20PlainEdition(binding, route, projectionSHA256) {
  const sourcePath = route?.url;
  const match = typeof sourcePath === 'string' && sourcePath.match(/^\/reader\/likutay-halachos\/4\/([1-9][0-9]*)$/);
  const row = match && binding?.sections?.[match[1]];
  const sectionPath = match ? `/reader-plain/likutay-halachos/4/${match[1]}/` : null;
  if (binding?.schema !== 'lh20-plain-binding-v1' || typeof projectionSHA256 !== 'string' ||
      !digestPattern.test(projectionSHA256) || binding.projectionSHA256 !== projectionSHA256 ||
      !match || !Array.isArray(binding.routes) || !binding.routes.includes(Number(match[1])) || !row || row.sourceUrl !== sourcePath ||
      row.url !== sectionPath || !Number.isSafeInteger(row.segments) || row.segments < 1 ||
      row.segments !== route?.segments?.length || !formats.every(name =>
        typeof row.sectionSHA256?.[name] === 'string' && digestPattern.test(row.sectionSHA256[name]))) {
    return { volume: 20, projectionSHA256: '', sourcePath: null, sectionPath: null, segments: 0, sectionSHA256: {} };
  }
  return { volume: 20, projectionSHA256, sourcePath, sectionPath, segments: row.segments,
    sectionSHA256: { ...row.sectionSHA256 } };
}

// Admit before URL normalization: WHATWG URL would otherwise erase traversal.
// Catalog metadata (bookId/part/torah) is deliberately not a routing authority.
function admittedPath(raw, origin, prefix) {
  if (typeof raw !== 'string' || /[\u0000-\u001f\u007f?#\\<>"'`]/.test(raw)) return null;
  const match = raw.match(/^(?:https?:\/\/[^/]+)?(\/.*)$/);
  if (!match || raw.startsWith('//')) return null;
  const parts = match[1].split('/').slice(1);
  if (parts.at(-1) === '') parts.pop();
  try {
    if (parts.some(p => !p || ['.', '..'].includes(decodeURIComponent(p)) ||
      /[/\\?#%<>"'`\u0000-\u001f\u007f]/.test(decodeURIComponent(p)))) return null;
    const url = new URL(raw, origin);
    if (url.origin !== origin || url.username || url.password || !url.pathname.startsWith(prefix)) return null;
    return url.pathname;
  } catch { return null; }
}

/** One successful catalog read per build resolver. Failed prerequisites are not cached. */
export function createReaderPlainAvailability({ publicDir = defaultPublicDir, site = 'https://ajew.org' } = {}) {
  const root = resolve(publicDir instanceof URL ? fileURLToPath(publicDir) : publicDir);
  const origin = new URL(site).origin;
  let catalog;
  const files = new Map();
  function regularFile(path, memoize = true) {
    if (memoize && files.has(path)) return files.get(path);
    const parts = path.split('/').filter(Boolean);
    let current = root;
    let valid = false;
    try {
      const rootStat = lstatSync(current);
      valid = rootStat.isDirectory() && !rootStat.isSymbolicLink();
      for (let i = 0; valid && i < parts.length; i++) {
        current = join(current, decodeURIComponent(parts[i]));
        const stat = lstatSync(current);
        valid = !stat.isSymbolicLink() && (i === parts.length - 1 ? stat.isFile() && stat.size > 0 : stat.isDirectory());
      }
    } catch { valid = false; }
    if (memoize) files.set(path, valid);
    return valid;
  }
  function loadCatalog(memoize = true) {
    if (memoize && catalog) return catalog;
    const path = join(root, 'reader-plain/index.json');
    if (!regularFile('/reader-plain/index.json', false)) {
      throw new Error(`Plain reader prerequisite: missing, empty, nonregular or symlinked generated catalog: ${path}. Run the plain export producer before rendering numeric reader pages.`);
    }
    let data;
    try { data = JSON.parse(readFileSync(path, 'utf8')); }
    catch (error) { throw new Error(`Plain reader prerequisite: invalid generated catalog: ${path}`, { cause: error }); }
    if (!data || !Array.isArray(data.entries) || data.total !== data.entries.length) {
      throw new Error(`Plain reader prerequisite: invalid entries/total in generated catalog: ${path}`);
    }
    const next = new Map();
    for (const row of data.entries) {
      const source = admittedPath(row?.sourceUrl, origin, '/reader/');
      // Reviewed/manual entries without sourceUrl do not govern numeric routes.
      if (!source || !numericReader.test(source)) continue;
      const key = source.replace(/\/$/, '');
      const target = admittedPath(row.url, origin, '/reader-plain/');
      const value = target && target.endsWith('/') && target.split('/').length >= 5 ? target : null;
      // A conflicting or unsafe choice poisons only this exact source route.
      // Identical sourceUrl/url rows are legitimate and deduplicate.
      if (!next.has(key)) next.set(key, { target: value, row });
      else {
        const prior = next.get(key);
        if (prior?.target !== value) next.set(key, null);
        else if (prior) prior.multiple = true;
      }
    }
    if (memoize) catalog = next; // Publish only after a complete successful parse.
    return next;
  }
  return function availability(pathname, edition) {
    if (!numericReader.test(pathname)) return null;
    const source = admittedPath(pathname, origin, '/reader/');
    const unavailable = { state: 'unavailable', source: source ? origin + source.replace(/\/$/, '') : null, section: null, work: null };
    if (!source) return unavailable;
    let entry;
    // Recheck the scoped edition's manifest and files together. A long-lived
    // preview renderer must not reuse a successful check after regeneration.
    try { entry = loadCatalog(!edition).get(source.replace(/\/$/, '')); }
    catch (error) {
      // The corrected teaching itself is available without an admitted export.
      if (edition) return unavailable;
      throw error;
    }
    const target = entry?.target;
    // An older Reader caller must not advertise these reviewed edition bodies.
    if ([8,9,10,11,12,13,20].includes(entry?.row.editionVolume) && edition?.volume !== entry.row.editionVolume) return unavailable;
    if (!target || !formats.every(name => regularFile(target + name, !edition))) return unavailable;
    if (edition) {
      const { row, multiple } = entry;
      if (multiple || row.editionProjectionSHA256 !== edition.projectionSHA256 || row.segments !== edition.segments ||
          target !== edition.sectionPath) return unavailable;
      if ([8,9,10,11,12,13,20].includes(edition.volume) && (row.editionVolume !== edition.volume ||
          source.replace(/\/$/, '') !== edition.sourcePath || row.sourceUrl !== edition.sourcePath)) return unavailable;
      try {
        if (!formats.every(name => {
          const hash = row.sectionSHA256?.[name];
          return typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash) &&
            (edition.volume !== 20 || hash === edition.sectionSHA256?.[name]) &&
            createHash('sha256').update(readFileSync(join(root, target, name))).digest('hex') === hash;
        })) return unavailable;
      } catch { return unavailable; }
    }
    const book = '/reader-plain/' + target.split('/')[2] + '/';
    const checked = path => regularFile(path) ? origin + path : null;
    return {
      state: 'available', source: unavailable.source,
      section: { html: origin + target, txt: origin + target + 'index.txt', markdown: origin + target + 'index.md', json: origin + target + 'index.json' },
      // The section manifest does not authenticate whole-book artifacts.
      work: edition ? { html: null, txt: null, markdown: null }
        : { html: checked(book + 'index.html') ? origin + book : null, txt: checked(book + 'full.txt'), markdown: checked(book + 'full.md') },
    };
  };
}

export function getReaderPlainAvailability(pathname, site = 'https://ajew.org', edition) {
  const origin = new URL(site).origin;
  if (!buildResolvers.has(origin)) buildResolvers.set(origin, createReaderPlainAvailability({ site: origin }));
  return buildResolvers.get(origin)(pathname, edition);
}

export function readerPlainAlternates(access) {
  if (!access?.section) return [];
  const { section, work } = access;
  return [
    ['text/html', 'Plain text reader page', section.html],
    ['text/plain', 'Plain text TXT', section.txt],
    ['text/markdown', 'Plain text Markdown', section.markdown],
    ['application/json', 'Plain text JSON', section.json],
    ['text/plain', 'Complete work plain text', work.txt],
    ['text/markdown', 'Complete work Markdown', work.markdown],
  ].filter(([, , href]) => href);
}
