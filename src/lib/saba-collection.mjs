import fs from 'node:fs';
import { createHash } from 'node:crypto';

// Only reviewed rows are in this manifest. The full archive is not an import source.
const { pictures, rights, credit, archive } = JSON.parse(fs.readFileSync('src/data/saba-collection.json', 'utf8'));
export { rights, credit, archive };
export const sabaByUrl = new Map();
const originalIds = new Set();
const hashes = new Set();
export const sabaCollection = pictures.map(p => {
  if (!/^\/images\/saba(?:-collection)?\/[\w.-]+\.jpe?g$/i.test(p.url) ||
      p.existing !== p.url.startsWith('/images/saba/') || sabaByUrl.has(p.url) ||
      hashes.has(p.digest) || !p.sources.length || !p.title || !p.alt || !p.subjects.length ||
      !['photograph', 'video-still'].includes(p.kind) || p.sources[0].id !== p.id ||
      createHash('sha256').update(fs.readFileSync(`public${p.url}`)).digest('hex') !== p.digest) {
    throw new Error(`Invalid or changed Saba photograph: ${p.id}`);
  }
  for (const source of p.sources) {
    if (!Number.isSafeInteger(source.id) || originalIds.has(source.id) ||
        !source.original.startsWith('https://archive.org/download/saba-yisroel-odesser-photos-k20-njj-ajew/') ||
        source.post !== `https://t.me/k20_nJJ/${source.id}`) throw new Error(`Invalid Saba source: ${source.id}`);
    originalIds.add(source.id);
  }
  hashes.add(p.digest);
  const kindLabel = p.kind === 'video-still' ? 'Video still / פריים מסרט' : 'Photograph / צילום';
  const search = ['Saba Sabba Yisroel Ber Dov Odesser Na Nach סבא ישראל בר אודסר נ נח k20_nJJ',
    kindLabel, p.title, p.alt, ...p.subjects, ...p.tags, ...p.sources.map(s => s.id)].join(' ');
  const picture = { ...p, kindLabel, search, detailPage: `/gallery/saba-collection/#photo-${p.id}` };
  sabaByUrl.set(p.url, picture);
  return picture;
});
export const newSabaPictures = sabaCollection.filter(p => !p.existing);
