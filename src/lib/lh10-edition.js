import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const lh10Home = '/reader/likutay-halachos/volume-10';
export const lh10DevotionalSections = Object.freeze(['tikun-haklali', 'short-prayer', 'holy-yearning-soul-factory', 'rabbi-nachman-s-personal-attention']);
export const lh10ProjectionSHA256 = '071f1cf56b9777130639e7399a30bac22ac9d97c85cebf6d0125f6960159f513';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
let edition;
export function loadLh10() {
  if (edition) return edition;
  const raw = readFileSync('src/data/lh10-reader.json');
  if (hash(raw) !== lh10ProjectionSHA256) throw new Error('Volume 10 projection pin mismatch');
  const decoded = JSON.parse(raw);
  if (decoded.schema !== 'lh10-reader-projection-v1') throw new Error('Unexpected Volume 10 projection');
  return edition = decoded;
}
export function isLh10Teaching(part, torah) {
  return part === '2' && /^(38|39|4[0-4])$/.test(torah ?? '');
}
export function bindLh10Teaching(part, torah, path, raw, old) {
  if (!isLh10Teaching(part, torah)) return null;
  const chapter = loadLh10().routes[torah];
  if (!chapter || chapter.url !== path.replace(/\/$/, '') || chapter.owner !== old.id || hash(raw) !== chapter.legacySHA256) {
    throw new Error('Volume 10 route or earlier Reader preimage mismatch');
  }
  return chapter;
}
export function lh10Transport(chapter, old) {
  const { pins } = loadLh10();
  const { segments, title, hebrewTitle, legacyReferences } = chapter;
  return { id: old.id, title, hebrewTitle, navigation: old.navigation, segments,
    readerTransportVersion: 2,
    sourcePublication: { schema: 'lh-authenticated-publication-v1', edition: segments[0].sourceEdition,
      volume: 10, enSHA256: pins.en, heSHA256: pins.he,
      units: [{ unit: segments[0].sourceUnit, title, recordIndices: segments.map(row => row.index) }] },
    legacyAnnotationContext: old.segments.map(segment => {
      const sourceReferences = legacyReferences[String(segment.index)];
      return { index: segment.index, noteKey: `${old.id}:${segment.index}`, originalContext: segment,
        contextQualification: 'Earlier Reader text. The links identify overlapping Hebrew, not equivalent English passages or selections.',
        sourceReferences, sourceReferenceTargets: sourceReferences.map(reference => ({ reference, href: `#lh10-ref-${reference}` })) };
    }) };
}
export function lh10ReferenceUrl(reference) {
  const chapter = Object.values(loadLh10().routes).find(chapter => chapter.segments.some(row => row.sourceReference === reference));
  if (!chapter) throw new Error(`Unknown Volume 10 reference [${reference}]`);
  return `${chapter.url}/#lh10-ref-${reference}`;
}
export function lh10DirectoryItems(items) {
  const { routes } = loadLh10();
  return items.map(item => {
    const chapter = routes[String(item.number)];
    return chapter ? { ...item, title: chapter.title.split('\n')[0], hebrewTitle: chapter.hebrewTitle, url: chapter.url,
      paragraphs: chapter.segments.filter(row => row.sourceReference !== null).length, hasEnglish: true } : item;
  });
}
export function lh10PlainEdition(chapter) {
  return { volume: 10, projectionSHA256: lh10ProjectionSHA256, segments: chapter.segments.length,
    sourcePath: chapter.url, sectionPath: `${chapter.url.replace('/reader/', '/reader-plain/')}/` };
}
