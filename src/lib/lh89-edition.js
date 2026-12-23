import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const lh89ProjectionSHA256 = '0ab4f04f8c8d292dafa9fb6e0654f3d7dbfb2ebe01ac434eff6799125e5bc95c';
const hash = raw => createHash('sha256').update(raw).digest('hex');
let edition;

function load() {
  if (edition) return edition;
  const raw = readFileSync('src/data/lh89-reader.json');
  if (hash(raw) !== lh89ProjectionSHA256) throw new Error('Volume 8–9 projection pin mismatch');
  const parsed = JSON.parse(raw);
  if (parsed.schema !== 'lh89-reader-projection-v1') throw new Error('Unexpected Volume 8–9 projection');
  return edition = parsed;
}

export function isLh89Teaching(part, torah) {
  return part === '2' && /^(19|2[0-9]|3[0-7])$/.test(torah ?? '');
}

export function bindLh89Teaching(part, torah, pathname, raw, old) {
  if (!isLh89Teaching(part, torah)) return null;
  const chapter = load().routes[torah];
  if (!chapter || chapter.url !== pathname.replace(/\/$/, '') || old.id !== chapter.owner || hash(raw) !== chapter.legacySHA256) {
    throw new Error('Volume 8–9 route or earlier Reader owner mismatch');
  }
  return chapter;
}

export function lh89Transport(chapter, old) {
  const { segments, title, hebrewTitle, legacyReferences, publication } = chapter;
  return { id: old.id, title, hebrewTitle, navigation: old.navigation,
    segments, aligned_segments: segments, totalParagraphs: segments.length, hasEnglish: true, hasNikud: true,
    readerTransportVersion: 2, sourcePublication: publication,
    legacyAnnotationContext: old.segments.map(segment => {
      const sourceReferences = legacyReferences[String(segment.index)];
      return { index: segment.index, noteKey: `${old.id}:${segment.index}`, originalContext: segment,
        contextQualification: 'Earlier Reader text. Links indicate exact Hebrew overlap, not equivalence of an earlier English selection.',
        sourceReferences, sourceReferenceTargets: sourceReferences.map(reference => ({ reference, href: `#lh${publication.volume}-ref-${reference}` })) };
    }) };
}

export function lh89PlainEdition(chapter) {
  return { volume: chapter.publication.volume, projectionSHA256: lh89ProjectionSHA256, segments: chapter.segments.length,
    sourcePath: chapter.url, sectionPath: `${chapter.url.replace('/reader/', '/reader-plain/')}/` };
}

export function lh89StudyAidLinks() {
  return Object.values(load().routes).map(chapter => ({
    title: chapter.title.split('\n')[0], hebrewTitle: chapter.hebrewTitle,
    volume: chapter.publication.volume, href: `${chapter.url}#${chapter.publication.units[0].aidAnchor}`,
  }));
}

export function lh89DirectoryItems(items) {
  const { routes } = load();
  return items.map(item => {
    const chapter = routes[String(item.number)];
    return chapter ? { ...item, title: chapter.title.split('\n')[0], hebrewTitle: chapter.hebrewTitle, url: chapter.url,
      paragraphs: chapter.segments.filter(row => row.sourceReference !== null).length, hasEnglish: true } : item;
  });
}
