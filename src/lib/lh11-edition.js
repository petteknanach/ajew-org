import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const lh11Home = '/reader/likutay-halachos/volume-11';
export const lh11ProjectionSHA256 = '9b6172d66f0550bfe9ea942cd39c9f11c492b4e48158893c3e76cf8c8eefbeb7';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
let edition;
export function loadLh11() {
  if (edition) return edition;
  const raw = readFileSync('src/data/lh11-reader.json');
  if (hash(raw) !== lh11ProjectionSHA256) throw new Error('Volume 11 projection pin mismatch');
  const decoded = JSON.parse(raw);
  if (decoded.schema !== 'lh11-reader-projection-v1' || Object.keys(decoded.routes).join(',') !== '45,46,47,48') throw new Error('Unexpected Volume 11 projection');
  return edition = decoded;
}
export function isLh11Teaching(part, torah) {
  return part === '2' && /^4[5-8]$/.test(torah ?? '');
}
export function bindLh11Teaching(part, torah, path, raw, old) {
  if (!isLh11Teaching(part, torah)) return null;
  const chapter = loadLh11().routes[torah];
  if (!chapter || chapter.url !== path.replace(/\/$/, '') || chapter.owner !== old.id || hash(raw) !== chapter.legacySHA256) {
    throw new Error('Volume 11 route or earlier Reader preimage mismatch');
  }
  return chapter;
}
export function lh11Transport(chapter, old) {
  const { pins } = loadLh11();
  const { segments, title, hebrewTitle, legacyReferences } = chapter;
  return { id: old.id, title, hebrewTitle, navigation: old.navigation, segments,
    readerTransportVersion: 2,
    sourcePublication: { schema: 'lh-authenticated-publication-v1', edition: segments[0].sourceEdition,
      volume: 11, enSHA256: pins.en, heSHA256: pins.he,
      units: chapter.units.map(({ unit, title, recordIndices }) => ({ unit, title, recordIndices })) },
    legacyAnnotationContext: old.segments.map(segment => {
      const sourceReferences = legacyReferences[String(segment.index)];
      return { index: segment.index, noteKey: `${old.id}:${segment.index}`, originalContext: segment,
        contextQualification: 'Earlier Reader text. The links identify overlapping Hebrew, not equivalent English passages or selections.',
        sourceReferences, sourceReferenceTargets: sourceReferences.map(reference => ({ reference, href: `#lh11-ref-${reference}` })) };
    }) };
}
export function lh11ReferenceUrl(reference) {
  const chapter = Object.values(loadLh11().routes).find(chapter => chapter.segments.some(row => row.sourceReference === reference));
  if (!chapter) throw new Error(`Unknown Volume 11 reference [${reference}]`);
  return `${chapter.url}/#lh11-ref-${reference}`;
}
export function lh11DirectoryItems(items) {
  const { routes } = loadLh11();
  return items.map(item => {
    const chapter = routes[String(item.number)];
    return chapter ? { ...item, title: chapter.units.map(unit => unit.title).join(' · '), hebrewTitle: chapter.units.map(unit => unit.hebrewTitle.trim()).join(' · '), url: chapter.url,
      paragraphs: chapter.segments.filter(row => row.sourceReference !== null).length, hasEnglish: true } : item;
  });
}
export function lh11PlainEdition(chapter) {
  return { volume: 11, projectionSHA256: lh11ProjectionSHA256, segments: chapter.segments.length,
    sourcePath: chapter.url, sectionPath: `${chapter.url.replace('/reader/', '/reader-plain/')}/` };
}
