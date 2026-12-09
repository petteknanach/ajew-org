// Established reference aliases and text/Reader identifiers, from the legacy local lookup.
const HEBREW_TO_ENGLISH = {
  // Torah
  'בראשית': 'Genesis', 'שמות': 'Exodus', 'ויקרא': 'Leviticus',
  'במדבר': 'Numbers', 'דברים': 'Deuteronomy',
  // Nevi'im
  'יהושע': 'Joshua', 'שופטים': 'Judges',
  'שמואל': 'I Samuel', 'שמואל א': 'I Samuel', 'שמואל ב': 'II Samuel',
  'מלכים': 'I Kings', 'מלכים א': 'I Kings', 'מלכים ב': 'II Kings',
  'ישעיהו': 'Isaiah', 'ישעיה': 'Isaiah',
  'ירמיהו': 'Jeremiah', 'ירמיה': 'Jeremiah',
  'יחזקאל': 'Ezekiel',
  'הושע': 'Hosea', 'יואל': 'Joel', 'עמוס': 'Amos', 'עובדיה': 'Obadiah',
  'יונה': 'Jonah', 'מיכה': 'Micah', 'נחום': 'Nahum', 'חבקוק': 'Habakkuk',
  'צפניה': 'Zephaniah', 'חגי': 'Haggai', 'זכריה': 'Zechariah', 'מלאכי': 'Malachi',
  // Ketuvim
  'תהלים': 'Psalms', 'תהילים': 'Psalms', 'משלי': 'Proverbs', 'איוב': 'Job',
  'שיר השירים': 'Song of Songs', 'רות': 'Ruth', 'איכה': 'Lamentations',
  'קהלת': 'Ecclesiastes', 'אסתר': 'Esther', 'דניאל': 'Daniel',
  'עזרא': 'Ezra', 'נחמיה': 'Nehemiah',
  'דברי הימים': 'I Chronicles', 'דברי הימים א': 'I Chronicles', 'דברי הימים ב': 'II Chronicles',
  // Talmud Bavli
  'ברכות': 'Berakhot', 'שבת': 'Shabbat', 'ערובין': 'Eruvin', 'עירובין': 'Eruvin',
  'פסחים': 'Pesachim', 'ביצה': 'Beitzah', 'ראש השנה': 'Rosh Hashanah',
  'תענית': 'Taanit', 'מגילה': 'Megillah', 'סוכה': 'Sukkah', 'חגיגה': 'Chagigah',
  'יומא': 'Yoma', 'שקלים': 'Shekalim', 'מועד קטן': 'Moed Katan',
  'יבמות': 'Yevamot', 'כתובות': 'Ketubot', 'נדרים': 'Nedarim',
  'נזיר': 'Nazir', 'סוטה': 'Sotah', 'גיטין': 'Gittin', 'קידושין': 'Kiddushin',
  'בבא קמא': 'Bava Kamma', 'בבא מציעא': 'Bava Metzia', 'בבא בתרא': 'Bava Batra',
  'סנהדרין': 'Sanhedrin', 'מכות': 'Makkot', 'שבועות': 'Shevuot',
  'עבודה זרה': 'Avodah Zarah', 'הוריות': 'Horayot',
  'זבחים': 'Zevachim', 'מנחות': 'Menachot', 'חולין': 'Chullin',
  'בכורות': 'Bekhorot', 'ערכין': 'Arakhin', 'נדה': 'Niddah',
  'תמיד': 'Tamid', 'תמורה': 'Temurah', 'כריתות': 'Keritot', 'מעילה': 'Meilah',
};
const HEB_NUMS = {
  'א': 1, 'ב': 2, 'ג': 3, 'ד': 4, 'ה': 5, 'ו': 6, 'ז': 7, 'ח': 8, 'ט': 9,
  'י': 10, 'כ': 20, 'ל': 30, 'מ': 40, 'נ': 50, 'ס': 60, 'ע': 70, 'פ': 80, 'צ': 90,
  'ק': 100, 'ר': 200, 'ש': 300, 'ת': 400,
  'ך': 20, 'ם': 40, 'ן': 50, 'ף': 80, 'ץ': 90,
};
const TANACH_TEXT_SLUG = {
  'Genesis': 'genesis', 'Exodus': 'exodus', 'Leviticus': 'leviticus',
  'Numbers': 'numbers', 'Deuteronomy': 'deuteronomy',
  'Joshua': 'joshua', 'Judges': 'judges',
  'I Samuel': 'i-samuel', 'II Samuel': 'ii-samuel',
  'I Kings': 'i-kings', 'II Kings': 'ii-kings',
  'Isaiah': 'isaiah', 'Jeremiah': 'jeremiah', 'Ezekiel': 'ezekiel',
  'Hosea': 'hosea', 'Joel': 'joel', 'Amos': 'amos', 'Obadiah': 'obadiah',
  'Jonah': 'jonah', 'Micah': 'micah', 'Nahum': 'nahum',
  'Habakkuk': 'habakkuk', 'Zephaniah': 'zephaniah',
  'Haggai': 'haggai', 'Zechariah': 'zechariah', 'Malachi': 'malachi',
  'Psalms': 'psalms', 'Proverbs': 'proverbs', 'Job': 'job',
  'Song of Songs': 'song-of-songs', 'Ruth': 'ruth',
  'Lamentations': 'lamentations', 'Ecclesiastes': 'ecclesiastes',
  'Esther': 'esther', 'Daniel': 'daniel', 'Ezra': 'ezra',
  'Nehemiah': 'nehemiah', 'I Chronicles': 'i-chronicles', 'II Chronicles': 'ii-chronicles',
};
const TANACH_READER_SLUG = {
  'Genesis': 'bereishit', 'Exodus': 'shemos', 'Leviticus': 'vayikra',
  'Numbers': 'bamidbar', 'Deuteronomy': 'devarim',
  'Joshua': 'yehoshua', 'Judges': 'shoftim',
  'I Samuel': 'shmuel-a', 'II Samuel': 'shmuel-b',
  'I Kings': 'melachim-a', 'II Kings': 'melachim-b',
  'Isaiah': 'yeshayahu', 'Jeremiah': 'yirmiyahu', 'Ezekiel': 'yechezkel',
  'Hosea': 'hoshea', 'Joel': 'yoel', 'Amos': 'amos', 'Obadiah': 'ovadya',
  'Jonah': 'yonah', 'Micah': 'michah', 'Nahum': 'nachum',
  'Habakkuk': 'havakkuk', 'Zephaniah': 'tzefanya',
  'Haggai': 'chaggai', 'Zechariah': 'zecharya', 'Malachi': 'malachi',
  'Psalms': 'tehillim', 'Proverbs': 'mishlei', 'Job': 'iyov',
  'Song of Songs': 'shir-hashirim', 'Ruth': 'rus',
  'Lamentations': 'eicha', 'Ecclesiastes': 'koheles',
  'Esther': 'esther', 'Daniel': 'daniel', 'Ezra': 'ezra',
  'Nehemiah': 'nechemia',
  'I Chronicles': 'divrei-hayamim-a', 'II Chronicles': 'divrei-hayamim-b',
};
const TALMUD_TEXT_SLUG = {
  'Berakhot': 'brachot', 'Shabbat': 'shabbat', 'Eruvin': 'eruvin',
  'Pesachim': 'pesachim', 'Shekalim': 'shekalim',
  'Rosh Hashanah': 'rosh-hashana', 'Yoma': 'yoma',
  'Sukkah': 'sukkah', 'Beitzah': 'beitzah', 'Taanit': 'taanit',
  'Megillah': 'megillah', 'Moed Katan': 'moed-katan', 'Chagigah': 'chagigah',
  'Yevamot': 'yevamot', 'Ketubot': 'ketubot', 'Nedarim': 'nedarim',
  'Nazir': 'nazir', 'Sotah': 'sotah', 'Gittin': 'gittin', 'Kiddushin': 'kiddushin',
  'Bava Kamma': 'bava-kamma', 'Bava Metzia': 'bava-metzia', 'Bava Batra': 'bava-batra',
  'Sanhedrin': 'sanhedrin', 'Makkot': 'makkot', 'Shevuot': 'shevuot',
  'Avodah Zarah': 'avodah-zarah', 'Horayot': 'horayot',
  'Zevachim': 'zevachim', 'Menachot': 'menachot', 'Chullin': 'chullin',
  'Bekhorot': 'bechorot', 'Arakhin': 'arachin', 'Temurah': 'temurah',
  'Keritot': 'keritot', 'Meilah': 'meilah', 'Niddah': 'niddah', 'Tamid': 'tamid',
};
const TALMUD_READER_SLUG = {
  'Berakhot': 'brachot', 'Shabbat': 'shabbat', 'Eruvin': 'eruvin',
  'Pesachim': 'psachim', 'Shekalim': 'shkalim',
  'Rosh Hashanah': 'rosh-hashana', 'Yoma': 'yoma',
  'Sukkah': 'sukkah', 'Beitzah': 'beitza', 'Taanit': 'taanit',
  'Megillah': 'megillah', 'Moed Katan': 'moed-katan', 'Chagigah': 'chagigah',
  'Yevamot': 'yevamot', 'Ketubot': 'ketubot', 'Nedarim': 'nedarim',
  'Nazir': 'nazir', 'Sotah': 'sotah', 'Gittin': 'gittin', 'Kiddushin': 'kiddushin',
  'Bava Kamma': 'bava-kamma', 'Bava Metzia': 'bava-metzia', 'Bava Batra': 'bava-batra',
  'Sanhedrin': 'sanhedrin', 'Makkot': 'makkot', 'Shevuot': 'shevuot',
  'Avodah Zarah': 'avodah-zarah', 'Horayot': 'horayot',
  'Zevachim': 'zevachim', 'Menachot': 'menachot', 'Chullin': 'chulin',
  'Bekhorot': 'bechorot', 'Arakhin': 'arachin', 'Temurah': 'temurah',
  'Keritot': 'keritot', 'Meilah': 'meilah', 'Niddah': 'niddah', 'Tamid': 'tamid',
};

const fold = s => s.toLowerCase().replace(/\s+/g, ' ').trim();
const canonical = new Map(Object.keys({...TANACH_TEXT_SLUG, ...TALMUD_TEXT_SLUG}).map(key => [fold(key), key]));
for (const [alias, key] of Object.entries(HEBREW_TO_ENGLISH)) {
  if (canonical.has(fold(key))) canonical.set(fold(alias), key);
}
const aliases = [...canonical].sort(([a], [b]) => b.length - a.length).map(([name, book]) => ({
  book,
  splitOrdinal: / [אב]$/.test(name),
  // Dotted multiword aliases may have padding around the single dot, but
  // repeated dots are not title whitespace. Keep raw offsets for the locator.
  prefix: new RegExp('^' + name.split(' ').map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(?: *\\. *| +)')),
}));

export const REFERENCE_BOOKS = Object.freeze(Object.fromEntries(
  [...new Set(canonical.values())].map(book => {
    const bavli = Object.hasOwn(TALMUD_TEXT_SLUG, book);
    const textSlug = bavli ? TALMUD_TEXT_SLUG[book] : TANACH_TEXT_SLUG[book];
    const routeSlug = bavli ? TALMUD_READER_SLUG[book] : TANACH_READER_SLUG[book];
    return [book, Object.freeze({ kind: bavli ? 'bavli' : 'tanach', textSlug,
      route: `${bavli ? 'talmud-bavli' : 'tanach'}-${routeSlug}` })];
  })
));

function numberPart(raw) {
  if (/^[1-9][0-9]{0,2}$/.test(raw)) return Number(raw);
  if (!/^(?:[א-ת]{1,6}['׳’]?|[א-ת]{1,5}["״][א-ת])$/.test(raw)) return null;
  const s = raw.replace(/['"״׳’]/g, '');
  const values = [...s].map(ch => HEB_NUMS[ch]);
  if (values.some((v, i) => !v || (i && v > values[i-1] && !['טו','טז'].includes(s)))) return null;
  const n = values.reduce((a,b) => a+b, 0);
  return n <= 999 ? n : null;
}

export function parseReference(input) {
  if (typeof input !== 'string' || input.length > 120) return null;
  const normalized = fold(input);
  const hebrewInput = /^[א-ת]/.test(normalized);

  // Match the longest book name before splitting Hebrew coordinates. A colon
  // after the part in a split book must not make the shorter alias win.
  const boundary = hebrewInput ? /[ .,:-]/ : /[ .,:]/;
  let hit;
  for (const {prefix, book, splitOrdinal} of aliases) {
    const title = prefix.exec(normalized);
    if (!title) continue;
    let end = title[0].length;
    if (hebrewInput && splitOrdinal && /['׳’"״“”]/.test(normalized.charAt(end))) {
      // A marked split-book ordinal belongs to the book, not its chapter.
      if (!/['׳’]/.test(normalized.charAt(end))) return null;
      end++;
      if (end < normalized.length && !boundary.test(normalized.charAt(end))) return null;
    }
    if (end === normalized.length || boundary.test(normalized.charAt(end))) {
      hit = {book, end};
      break;
    }
  }
  if (!hit) return null;
  const {book, end} = hit;
  const suffix = normalized.slice(end);
  // Consume one title boundary, never a punctuation run. A title alone can
  // default to chapter one; a supplied separator without coordinates cannot.
  const delimiter = (hebrewInput && /^-(?=[א-ת])/.exec(suffix)) || /^(?: *[.,:] *| +)/.exec(suffix);
  if (suffix && (!delimiter || delimiter[0].length === suffix.length)) return null;
  const rest = suffix ? suffix.slice(delimiter[0].length) : '1';
  const spec = REFERENCE_BOOKS[book];
  if (spec.kind === 'bavli') {
    const latin = /^([1-9][0-9]{0,2})(?:(?: *\. *| *)([ab]))?$/.exec(rest);
    // A single period immediately after a Hebrew daf is amud a, as in the
    // visible shortcuts. It is not a general-purpose trailing delimiter.
    const hebrew = /^([א-ת׳״'"’]+)(?:\.|(?: *\. *| +)(?:עמוד(?: *\. *| +)|ע[״"]?(?: *\. *| *))?([אב]))?$/.exec(rest);
    if (!latin && !hebrew) return null;
    const daf = numberPart((latin || hebrew)[1]);
    const side = latin?.[2] === 'b' || hebrew?.[2] === 'ב' ? 'b' : 'a';
    if (!daf) return null;
    return {book, key: `${daf}${side}`, verse: null};
  }
  // Require two real numerals around a single coordinate separator. Hebrew
  // permits an attached or fully spaced hyphen, but never a signed numeral.
  const coordinates = hebrewInput
    ? /^([^ .,:-]+)(?:(?: *[.,:] *| +- +|-| +)([^ .,:-]+))?$/
    : /^([^ .,:-]+)(?:(?: *[.,:] *| +)([^ .,:-]+))?$/;
  const match = coordinates.exec(rest);
  if (!match) return null;
  const chapter = numberPart(match[1]);
  const verse = match[2] ? numberPart(match[2]) : null;
  if (!chapter || (match[2] && !verse)) return null;
  return {book, key: String(chapter), verse};
}

export async function loadReference(input, catalog, fetchData = fetch) {
  const ref = parseReference(input);
  if (!ref || !Object.hasOwn(catalog, ref.book)) return null;
  const {book, key, verse} = ref;
  const spec = REFERENCE_BOOKS[book];
  const entries = catalog[book];
  if (!Object.hasOwn(entries, key)) return null;
  const response = await fetchData(`/texts/${spec.kind}/${spec.textSlug}/${key}.json`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Text is temporarily unavailable. Please try again.');
  const data = await response.json();
  let title, he;
  if (spec.kind === 'bavli') {
    if (`${data.dafNum}${data.amud}` !== key || !data.tractate || typeof data.text !== 'string' || !data.text.trim()) throw new Error('Reference text is unavailable.');
    title = `${data.tractate} דף ${data.daf} ${data.amudHe}`;
    he = data.text;
  } else {
    if (data.book !== spec.textSlug || String(data.chapter) !== key || !data.bookHe || !Array.isArray(data.verses) || !data.verses.length || data.verses.some(row => !Number.isSafeInteger(row.num) || typeof row.he !== 'string')) throw new Error('Reference text is unavailable.');
    const row = verse && data.verses.find(x => x.num === verse);
    if (verse && !row?.he) return null;
    title = `${data.bookHe} ${key}${verse ? ':' + verse : ''}`;
    he = verse ? row.he : data.verses.map(x => `(${x.num}) ${x.he}`).join(' ');
  }
  const n = parseInt(key, 10), isB = key.endsWith('b');
  const next = spec.kind === 'tanach' ? String(n+1) : isB ? `${n+1}a` : `${n}b`;
  const prev = spec.kind === 'tanach' ? String(n-1) : isB ? `${n}a` : `${n-1}b`;
  const neighbor = k => Object.hasOwn(entries, k) ? `${book}.${k}` : '';
  return {
    ref: `${book}.${key}${verse ? '.' + verse : ''}`, heRef: title, he, en: '',
    localUrl: entries[key] > 0 ? `/reader/${spec.route}/1/${entries[key]}/` : '',
    next: neighbor(next), prev: neighbor(prev)
  };
}
