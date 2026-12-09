import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { REFERENCE_BOOKS } from './reference-static.mjs';

export function createReferenceCatalog(root) {
  const catalog = Object.create(null);
  for (const [book, spec] of Object.entries(REFERENCE_BOOKS)) {
    const source = resolve(root, 'public', 'texts', spec.kind, spec.textSlug);
    if (!existsSync(source)) continue;
    const pattern = spec.kind === 'tanach' ? /^([1-9]\d{0,2})\.json$/ : /^([1-9]\d{0,2}[ab])\.json$/;
    const keys = readdirSync(source, {withFileTypes: true}).flatMap(f => {
      const hit = f.isFile() && pattern.exec(f.name); return hit ? [hit[1]] : [];
    }).sort();
    if (!keys.length) continue;
    const entries = Object.fromEntries(keys.map(k => [k, 0]));
    const reader = resolve(root, 'public', 'reader', spec.route, 'part-1');
    const template = resolve(root, 'src/pages/reader', spec.route, '[part]', '[torah].astro');
    const indexPath = resolve(reader, 'index.json');
    if (existsSync(indexPath) && existsSync(template)) {
      const index = JSON.parse(readFileSync(indexPath, 'utf8'));
      const routeSource = readFileSync(template, 'utf8');
      const bounds = /for \(let torah = ([1-9]\d*); torah <= ([1-9]\d*); torah\+\+\)/.exec(routeSource);
      if (index.bookId === spec.route && index.itemType === (spec.kind === 'bavli' ? 'daf' : 'chapter') && Array.isArray(index.items) && bounds && routeSource.includes("part: '1', torah: String(torah)")) {
        const seen = new Set(), blocked = new Set();
        for (const item of index.items) {
          const key = String(item.displayNumber), n = item.number;
          if (!Object.hasOwn(entries, key) || !Number.isSafeInteger(n) || n < Number(bounds[1]) || n > Number(bounds[2])) continue;
          if (seen.has(key) || blocked.has(n)) { entries[key] = 0; continue; }
          if (!existsSync(resolve(reader, `torah-${n}.json`))) continue;
          seen.add(key); blocked.add(n); entries[key] = n;
        }
      }
    }
    catalog[book] = entries;
  }
  if (!catalog.Genesis?.['1'] || !Object.hasOwn(catalog.Berakhot ?? {}, '5a')) throw new Error('Verse lookup source catalog is incomplete');
  return catalog;
}
