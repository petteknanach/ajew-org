import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const lh1213Home = '/reader/likutay-halachos/3';
export const lh1213ProjectionSHA256 = '14b06ffc29ea4c548e58dbf3bcd85e6e8d729a229c6e40dacdeec0cdd9098de5';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
let edition;
export function loadLh1213() {
  if (edition) return edition;
  const raw = readFileSync('src/data/lh1213-reader.json');
  if (hash(raw) !== lh1213ProjectionSHA256) throw new Error('Volumes 12–13 projection pin mismatch');
  const decoded = JSON.parse(raw);
  if (Object.keys(decoded.routes).join(',') !== '1,2,3,4,5,6,7,8,9,10,11,12,13') throw new Error('Unexpected Volumes 12–13 projection');
  return edition = decoded;
}
export function isLh1213Teaching(part, torah) {
  return part === '3' && /^(?:[1-9]|1[0-3])$/.test(torah ?? '');
}
export function bindLh1213Teaching(part, torah, path, raw, old) {
  if (!isLh1213Teaching(part, torah)) return null;
  const chapter = loadLh1213().routes[torah];
  if (!chapter || chapter.url !== path.replace(/\/$/, '') || chapter.owner !== old.id || hash(raw) !== chapter.legacySHA256) {
    throw new Error('Volumes 12–13 route or earlier Reader preimage mismatch');
  }
  return chapter;
}
export function lh1213Transport(chapter, old) {
  const { pins } = loadLh1213();
  const { segments, title, hebrewTitle, legacyReferences } = chapter;
  return { id: old.id, title, hebrewTitle, navigation: old.navigation, segments,
    readerTransportVersion: 2,
    sourcePublication: { schema: 'lh-authenticated-publication-v1', edition: segments[0].sourceEdition,
      volume: chapter.volume, enSHA256: pins[chapter.volume].en, heSHA256: pins[chapter.volume].he,
      units: chapter.units.map(({ unit, title, recordIndices }) => ({ unit, title, recordIndices })) },
    legacyAnnotationContext: old.segments.map(segment => {
      const sourceReferences = legacyReferences[String(segment.index)];
      return { index: segment.index, noteKey: `${old.id}:${segment.index}`, originalContext: segment,
        contextQualification: 'Earlier Reader text. The links identify overlapping Hebrew, not equivalent English passages or selections.',
        sourceReferences, sourceReferenceTargets: sourceReferences.map(reference => ({ reference, href: `#lh${chapter.volume}-ref-${reference}` })) };
    }) };
}
export function lh1213DirectoryItems(items) {
  const { routes } = loadLh1213();
  return items.map(item => {
    const chapter = routes[String(item.number)];
    return chapter ? { ...item, title: chapter.units.map(unit => unit.title).join(' · '), hebrewTitle: chapter.units.map(unit => unit.hebrewTitle.trim()).join(' · '), url: chapter.url,
      paragraphs: chapter.segments.filter(row => row.sourceReference !== null).length, hasEnglish: true } : item;
  });
}
export function lh1213PlainEdition(chapter) {
  return { volume: chapter.volume, projectionSHA256: lh1213ProjectionSHA256, segments: chapter.segments.length,
    sourcePath: chapter.url, sectionPath: `${chapter.url.replace('/reader/', '/reader-plain/')}/` };
}