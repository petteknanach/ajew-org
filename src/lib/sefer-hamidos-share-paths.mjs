import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The finite set of already published Reader collections needing a Share producer.
// Dedicated Share pages elsewhere retain their current behavior and credits.
const collections = {
  'sefer-hamidos-adulation': 38,
  'sefer-hamidos-anger': 49,
  'sefer-hamidos-fear-of-g-d': 46,
  'sefer-hamidos-grace': 37,
  'sefer-hamidos-honor': 48,
  'sefer-hamidos-israel-land-of-part-ii': 7,
  'sefer-hamidos-lineage-part-ii': 47,
  'sefer-hamidos-lost-article-part-ii': 8,
  'sefer-hamidos-marriage-part-ii': 41,
  'sefer-hamidos-nature-part-ii': 42,
  'sefer-hamidos-novelties-of-torah-part-ii': 40,
  'sefer-hamidos-philosophy': 39,
  'sefer-hamidos-purity-part-ii': 44,
  'sefer-hamidos-salvation': 45,
  'sefer-hamidos-seclusion-hisbodidus': 23,
  'sefer-hamidos-success': 26,
  'sefer-hamidos-superiority': 25,
  'sefer-hamidos-thoughts': 24,
  'sefer-hamidos-wandering-part-ii': 43,
};

// Preserve the existing credited Share pages and exact Reader-anchor fallbacks.
const retained = new Set([
  'sh-novelties-of-torah-part-ii-012-talis-pettek-en-20261009',
  'sh-novelties-of-torah-part-ii-012-talis-pettek-he-20261009',
  'sh-honor-024-chatgpt-a-en',
  'sh-honor-024-chatgpt-b-en',
  'sh-novelties-of-torah-part-ii-009-chatgpt-a-en',
  'sh-novelties-of-torah-part-ii-009-chatgpt-b-en',
  'sh-success-003-chatgpt-a-en',
  'sh-success-003-chatgpt-b-en',
  'sh-success-004-chatgpt-a-en',
  'sh-success-004-chatgpt-b-en',
]);

export function seferHaMidosSharePaths(publicRoot) {
  const read = (...parts) => JSON.parse(readFileSync(join(publicRoot, ...parts), 'utf8'));
  const routes = [];
  for (const [collection, topic] of Object.entries(collections)) {
    const manifest = read('images', collection, 'manifest.json');
    if (manifest.collection !== collection || Number(manifest.topic) !== topic) {
      throw new Error(`Wrong Share manifest for ${collection}`);
    }
    const source = read('reader', 'sefer-hamidos', `topic-${topic}.json`);
    const rows = new Map(source.segments.map(row => [row.index, row]));
    const seen = new Set();
    const prefix = `/images/${collection}/`;
    for (const entry of manifest.entries) {
      const row = rows.get(Number(entry.segment));
      if (!row) throw new Error(`Unknown Share teaching: ${collection}/${entry.segment}`);
      for (const img of entry.images) {
        if (img.language !== 'hebrew' && img.language !== 'english') continue;
        if (typeof img.path !== 'string' || !img.path.startsWith(prefix)) continue;
        const filename = img.path.slice(prefix.length).split('?')[0];
        const hit = /^([a-z0-9][a-z0-9-]*)\.png$/.exec(filename);
        if (!hit) continue;
        const slug = img.share_slug || hit[1];
        if (!/^[a-z0-9][a-z0-9-]*$/.test(slug) || retained.has(slug)) continue;
        if (seen.has(slug)) throw new Error(`Duplicate Share slug: ${collection}/${slug}`);
        seen.add(slug);
        const title = `Sefer HaMidos ${source.title} ${row.displayLabel || row.index} ${img.language} picture`;
        const description = img.language === 'hebrew' ? row.he : row.en;
        routes.push({ params: { collection, slug }, props: { image: img.path, title, description, readerPath: `/reader/sefer-hamidos/1/${topic}/#media-${slug}` } });
      }
    }
  }
  return routes;
}
