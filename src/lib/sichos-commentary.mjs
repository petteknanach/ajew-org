import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const folder = 'reader/likutay-nanach/volume-4';
// Match an item heading at the beginning of a paragraph, not a citation in its prose.
const heading = /^\s*(?:שיחות\s+(?:הר["״]ן\s+)?)?(?:(?:אות|סימן)\s+)?([א-ת]{1,4}(?:["״][א-ת])?)(?:\s*[-–־]\s*([א-ת]{1,4}))?\s*(?:[.:]\s|\s[-–—]\s)/u;
const letters = 'אבגדהוזחטיכלמנסעפצקרשת';
const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 200, 300, 400];
const finalLetters = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };

function declaredItem(text) {
  const match = heading.exec(text);
  if (!match) return null;
  if (match[2]) return -1; // A range is not the requested single siman.
  return [...match[1].replace(/["״]/gu, '')].reduce((total, letter) =>
    total + values[letters.indexOf(finalLetters[letter] || letter)], 0);
}

export function sichosCommentaryEntry(siman, publicDir = join(process.cwd(), 'public')) {
  if (!Number.isSafeInteger(siman) || siman < 1) return null;
  const section = `sichos-${siman}`;
  const filename = `${folder}/${section}.json`;
  let data;
  try {
    data = JSON.parse(readFileSync(join(publicDir, filename), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  const debtStudy = siman === 122 && data?.book === 'likutay-nanach' && data.part === 4 && data.torah === siman;
  const rows = data?.segments;
  if (!Array.isArray(rows) || declaredItem(rows[0]?.he) !== siman ||
      (!debtStudy && (data.book !== 'sichos' || data.section !== siman))) return null;
  const foreignStart = rows.findIndex(row => {
    const item = declaredItem(row?.he);
    return item !== null && item !== siman;
  });
  // Some imported section files also contain the following item's body. Only
  // the prefix owned by this siman belongs alongside the Reader teaching.
  const segmentLimit = foreignStart < 0 ? rows.length : foreignStart;
  return {
    subjectLabel: `Siman ${siman}`,
    related_commentaries: [{
      book: 'likutay-nanach',
      section,
      sectionNumber: siman,
      label: 'Likutay Nanach',
      sectionTitle: debtStudy ? 'מתי יש ללוות' : 'שיחות הר״ן',
      segmentLimit,
      dataUrl: `/${filename}`,
      // A numeric JSON asset is not a full-section Reader page.
      hideFullLink: true,
    }],
  };
}
