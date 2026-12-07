import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const lh18Home = '/reader/likutay-halachos/volume-18';
const editionPin = '7509a25f56ab0450fc3f71e5d5f37dfac2d9cc2729b1d01e28f28a08dc206d32';
const candidatePin = '68f44714b4c76cfc6992a2a1fa266a6a671b77fc98c20a2356fbbfa8f19aa554';
const digest = raw => createHash('sha256').update(raw).digest('hex');
let cached;

export function decodeLh18(raw) {
  if (digest(raw) !== candidatePin) throw new Error('Volume 18 projection pin mismatch');
  const edition = JSON.parse(raw);
  if (edition.schema !== 'lh18-reader-composition-v1' || edition.editionSHA256 !== editionPin) {
    throw new Error('Unqualified Volume 18 projection');
  }
  return edition;
}

export function loadLh18() {
  return cached ??= decodeLh18(readFileSync('src/data/lh18-reader.json'));
}

export function isLh18Teaching(part, torah) {
  return part === '3' && /^(6[6-9]|7[0-9]|80)$/.test(torah ?? '');
}

export function lh18PlainEdition(volume) {
  return { projectionSHA256: candidatePin, segments: volume.segments.length,
    sectionPath: volume.url.replace(/^\/reader\//, '/reader-plain/') + '/' };
}

export function bindLh18Teaching(part, torah, pathname, oldRaw, old) {
  if (!isLh18Teaching(part, torah)) return null;
  const volume = loadLh18().routes[torah];
  if (!volume || volume.owner !== old.id || volume.url !== pathname.replace(/\/$/, '') || digest(oldRaw) !== volume.legacySHA256) {
    throw new Error('Volume 18 route or earlier Reader preimage mismatch');
  }
  return volume;
}
