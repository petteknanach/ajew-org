import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const lh20Home = '/reader/likutay-halachos/volume-20';
export const lh20ProjectionSHA256 = '1e7c9482fde9c7ac95d6a3b0f57cc3f77f21ec190a58623c2b5bd39388595ad7';
const editionPin = '2b75c01e020a8a2c5641f1b3f6b60e3ceeb424f29133a859c950803aa16e4d8e';
const digest = raw => createHash('sha256').update(raw).digest('hex');
let cached;

export function decodeLh20(raw) {
  if (digest(raw) !== lh20ProjectionSHA256) throw new Error('Volume 20 projection pin mismatch');
  const edition = JSON.parse(raw);
  if (edition.schema !== 'lh20-reader-projection-v1' || edition.editionSHA256 !== editionPin) {
    throw new Error('Unqualified Volume 20 projection');
  }
  return edition;
}

export function loadLh20() {
  return cached ??= decodeLh20(readFileSync('src/data/lh20-reader.json'));
}

export function isLh20Teaching(part, torah) {
  return part === '4' && /^(19|2[0-9]|3[0-4])$/.test(torah ?? '');
}

export function bindLh20Teaching(part, torah, pathname, oldRaw, old) {
  if (!isLh20Teaching(part, torah)) return null;
  const chapter = loadLh20().routes[torah];
  if (!chapter || chapter.owner !== old.id || chapter.url !== pathname.replace(/\/$/, '') || digest(oldRaw) !== chapter.legacySHA256) {
    throw new Error('Volume 20 route or earlier Reader preimage mismatch');
  }
  return chapter;
}

export function lh20Transport(chapter) {
  return {id: chapter.owner ?? `lh-20-${chapter.id}`, title: chapter.title, hebrewTitle: chapter.hebrewTitle,
    sourcePublication: chapter.sourcePublication, readerTransportVersion: chapter.readerTransportVersion,
    segments: chapter.segments, legacyAnnotationContext: chapter.legacyAnnotationContext, navigation: chapter.navigation};
}

export function lh20PlainEdition(chapter) {
  // An earlier export must not be offered as this corrected edition.
  return { projectionSHA256: lh20ProjectionSHA256, segments: chapter.segments.length,
    sectionPath: chapter.url.replace(/^\/reader\//, '/reader-plain/') + '/' };
}

export function lh20DirectoryItems(items) {
  const { routes, additionalTeaching } = loadLh20();
  const extra = additionalTeaching['animal-signs-2'];
  const fields = chapter => ({ title: chapter.title.split('\n')[0], hebrewTitle: chapter.hebrewTitle, url: chapter.url,
    paragraphs: chapter.segments.filter(row => row.sourceReference !== null).length, hasEnglish: true });
  return items.flatMap(item => {
    const chapter = routes[String(item.number)];
    if (!chapter) return [item];
    const entry = { ...item, ...fields(chapter) };
    return item.number === 21 ? [entry, { ...fields(extra), displayNumber: 'Vol. 20' }] : [entry];
  });
}
