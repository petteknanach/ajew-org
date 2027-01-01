import fs from 'node:fs';
import { createHash } from 'node:crypto';
import AdmZip from 'adm-zip';

// Only reviewed rows are in this manifest. The full archive is not an import source.
const { pictures, rights, credit, archive } = JSON.parse(fs.readFileSync('src/data/saba-collection.json', 'utf8'));
export { rights, credit, archive };
export const sabaByUrl = new Map();
const originalIds = new Set();
const hashes = new Set();
// Keep adjacent video frames together in the source tree. Only individual,
// manifest-checked JPEGs are served. Never extract a member to a filesystem path.
const packDir = 'src/data/saba-stills';
export const stillPreviews = new Map();
for (const pack of fs.readdirSync(packDir)) {
  if (!/^\d+\.zip$/.test(pack)) throw new Error(`Invalid still pack: ${pack}`);
  const members = new AdmZip(`${packDir}/${pack}`).getEntries();
  if (!members.length || members.length > 100) throw new Error(`Invalid still count in ${pack}`);
  for (const member of members) {
    const name = member.entryName;
    const match = /^saba-[a-z0-9-]+-frame-\d+-(\d+)\.jpg$/.exec(name);
    if (!match || `${Math.floor(Number(match[1]) / 100)}.zip` !== pack ||
        stillPreviews.has(name) || member.header.size > 512 * 1024 || member.header.method !== 0) {
      throw new Error(`Invalid still in ${pack}: ${name}`);
    }
    stillPreviews.set(name, member.getData());
  }
}
let usedPreviews = 0;
const kindLabels = {
  photograph: 'Photograph / צילום',
  'video-still': 'Video still / פריים מסרט',
  'document-facsimile': 'Document facsimile / צילום מסמך',
  'archive-graphic': 'Archival graphic / גרפיקה ארכיונית',
};
function preview(p) {
  const local = `public${decodeURIComponent(p.url)}`;
  const name = p.url.split('/').at(-1);
  if (!Object.hasOwn(p, 'stillPack')) return fs.readFileSync(local);
  if (p.existing || p.kind !== 'video-still' || p.stillPack !== Math.floor(p.id / 100) ||
      !name.endsWith(`-${p.id}.jpg`) || !stillPreviews.has(name) || fs.existsSync(local)) {
    throw new Error(`Missing or conflicting still: ${p.id}`);
  }
  usedPreviews++;
  return stillPreviews.get(name);
}
export const sabaCollection = pictures.map(p => {
  if (!/^\/images\/(?:saba\/(?:[\w.-]|%20|%25)+|saba-collection\/[\w.-]+)\.jpe?g$/i.test(p.url) ||
      p.existing !== p.url.startsWith('/images/saba/') || sabaByUrl.has(p.url) ||
      hashes.has(p.digest) || !p.sources.length || !p.title || !p.alt || !p.subjects.length ||
      !Object.hasOwn(kindLabels, p.kind) || p.sources[0].id !== p.id ||
      createHash('sha256').update(preview(p)).digest('hex') !== p.digest) {
    throw new Error(`Invalid or changed Saba photograph: ${p.id}`);
  }
  for (const source of p.sources) {
    if (!Number.isSafeInteger(source.id) || originalIds.has(source.id) ||
        !source.original.startsWith('https://archive.org/download/saba-yisroel-odesser-photos-k20-njj-ajew/') ||
        source.post !== `https://t.me/k20_nJJ/${source.id}`) throw new Error(`Invalid Saba source: ${source.id}`);
    originalIds.add(source.id);
  }
  hashes.add(p.digest);
  const kindLabel = kindLabels[p.kind];
  const search = ['Saba Sabba Yisroel Ber Dov Odesser Na Nach סבא ישראל בר אודסר נ נח k20_nJJ',
    kindLabel, p.title, p.alt, ...p.subjects, ...p.tags, ...p.sources.map(s => s.id)].join(' ');
  const picture = { ...p, kindLabel, search, detailPage: `/gallery/saba-collection/#photo-${p.id}` };
  sabaByUrl.set(p.url, picture);
  return picture;
});
if (usedPreviews !== stillPreviews.size) throw new Error('Unlisted Saba video still');
// Keep the featured photos in their original order; interleave previously
// selected stills with their neighbours from the same sequence.
const kindOrder = Object.keys(kindLabels);
sabaCollection.sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind) ||
  (a.kind === 'video-still' ? a.id - b.id : 0));
export const newSabaPictures = sabaCollection.filter(p => !p.existing);
