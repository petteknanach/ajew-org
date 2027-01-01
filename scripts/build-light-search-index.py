#!/usr/bin/env python3
"""
Build split light search indexes for client-side search.
Produces two files:
  - light-search-index-he.json.gz — Hebrew text in x field (~31MB)
  - light-search-index-en.json.gz — English text in x field (~31MB)

Both share the same metadata (t, h, b, l) so docs can be merged if needed.
Strategy: serve preferred-language index first (~31MB), lazy-load the other
half only when user searches in the other language.
"""
import json, os, re, gzip, subprocess, sys
from pathlib import Path
from reader_search_routes import KABALA_BOOK_RE, discover_routed_sources
from reader_segment_order import in_reading_order
from lh06_07_search import project as project_lh06_07
from reviewed_chayay_exports import is_reviewed_source, search_document
from reviewed_alim_exports import is_reviewed_source as is_alim_source, search_document as alim_search_document
from reviewed_wrapup_exports import is_reviewed_source as is_wrapup_source, search_document as wrapup_search_document
from qualified_sichos291300_exports import is_source as is_sichos291300_source, search_document as sichos291300_search_document
from qualified_sichos301308_exports import is_source as is_sichos301308_source, search_document as sichos301308_search_document
from qualified_yimai_hatlaos_exports import is_source as is_yimai_source, search_document as yimai_search_document
from qualified_yereach_haeitanim_exports import is_source as is_yereach_source, search_document as yereach_search_document

from qualified_aitzoas362_exports import (is_archive as is_aitzoas_archive, is_source as is_aitzoas_source, load_edition as load_aitzoas_edition, checked_section as aitzoas_checked_section, search_text as aitzoas_search_text)
from lh18_search import ROUTES as LH18_ROUTES, load_documents as load_lh18_documents, source_path as lh18_source_path, wanted as lh18_wanted
from lh20_search import load_documents as load_lh20_documents
from lh1213_edition import search_documents as load_lh1213_documents
from lh11_edition import search_documents as load_lh11_documents
from lh10_edition import search_documents as load_lh10_documents
from lh89_edition import search_documents as load_lh89_documents

READER_DIR = Path('public/reader')
OUT_DIR = Path('public/data')
OUT_DIR.mkdir(parents=True, exist_ok=True)

def strip_nikud(text):
    return re.sub(r'[\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7]', '', text)

HE_KEYS = ('he', 'he_nikud', 'verse', 'verseText', 'commentary_he', 'text_he', 'hebrew', 'hebrew_text')
EN_KEYS = ('en', 'commentary_en', 'text_en', 'english', 'translation')
BOOK_SEARCH_ALIASES = {
    'yisroel-karduner': 'Israel Yisrael Yisroel Karduner Kardoner Karduner Letters רבי ישראל קרדונר קורדונר קארדונר מכתבי ישראל היילפרין',
    'chayey-moharan': 'Chayey Moharan Chayay Moharan Chayei Moharan The Life of Our Leader Rabbi Nachman Life of Rabbi Nachman חיי מוהרן חיי מוהר״ן',
    'yimay-shmuel': 'Yimay Shmuel Yemei Shmuel Yimei Shmuel Yimay Shmuel Volume 3 Rabbi Shmuel Horowitz רבי שמואל הורוויץ ימי שמואל חלק ג',
    'kaftor-vaferach-a': 'Kaftor VaFerach Kaftor VeFerach Knob and Flower Breslov Chachmei Lublin כפתור ופרח חכמי לובלין',
    'michtivay-yideedoos': 'Michtivay Yideedoos Michtavei Yedidut Michoel Michael Barzel מכתבי ידידות מיכאל ברזל',
    'liroas-biebay-hanachal': 'Liroas BiEbay HaNachal Lirot BeIbei HaNachal Michoel Michael Barzel לראות באבי הנחל לראות באב״י הנחל מיכאל ברזל',
}
kabala_catalog_path = Path('src/data/kabala-catalog.json')
kabala_titles = {}
if kabala_catalog_path.is_file():
    # A normal production build has the reviewed archive; source-only fixtures
    # can supply already materialized bodies without borrowing the archive.
    if Path('src/data/kabala-corpus.jsonl.gz').is_file():
        subprocess.run([sys.executable, str(Path(__file__).with_name('materialize-kabala.py'))], check=True)
    kabala_titles = {
        entry['id']: entry['title']
        for entry in json.loads(kabala_catalog_path.read_text(encoding='utf-8'))['entries']
        if entry.get('sections') and not entry.get('aliasOf')
    }
LAYER_KEYS = ('beginner', 'intermediate', 'scholarly')
HEBREW_NUMERALS = {
    'א':1,'ב':2,'ג':3,'ד':4,'ה':5,'ו':6,'ז':7,'ח':8,'ט':9,'י':10,
    'כ':20,'ך':20,'ל':30,'מ':40,'ם':40,'נ':50,'ן':50,'ס':60,'ע':70,
    'פ':80,'ף':80,'צ':90,'ץ':90,'ק':100,'ר':200,'ש':300,'ת':400,
}


def add_text(target, text, hebrew=False):
    text = (text or '').strip() if isinstance(text, str) else ''
    if not text:
        return
    target.append(strip_nikud(text) if hebrew else text)


def extract_segments(data):
    segments = data.get('segments', [])
    all_he = []
    all_en = []
    segment_map = []
    he_cursor = en_cursor = section = 0
    for position, seg in enumerate(in_reading_order(segments, data), 1):
        if not isinstance(seg, dict):
            continue
        seg_he = []
        seg_en = []

        # ``he`` and ``he_nikud`` are alternate renderings of one body.
        # Prefer the vocalized source so a Hebrew paragraph is not indexed twice.
        primary_he_keys = tuple(key for key in HE_KEYS if key not in ('he', 'he_nikud'))
        add_text(seg_he, seg.get('he_nikud') or seg.get('he'), hebrew=True)
        # Standard reader formats plus Tanach/Likutay-NaNach commentary fields.
        for key in primary_he_keys:
            add_text(seg_he, seg.get(key), hebrew=True)
        for key in EN_KEYS:
            add_text(seg_en, seg.get(key), hebrew=False)
        commentary = seg.get('commentary')
        if isinstance(commentary, dict):
            add_text(seg_he, commentary.get('he_nikud') or commentary.get('he'), hebrew=True)
            add_text(seg_en, commentary.get('en'), hebrew=False)

        # PNC 3-layer format: seg.layers.beginner.he / .en
        layers = seg.get('layers') or {}
        if isinstance(layers, dict):
            for level in LAYER_KEYS:
                l = layers.get(level) or {}
                if isinstance(l, dict):
                    add_text(seg_he, l.get('he_nikud') or l.get('he'), hebrew=True)
                    for key in primary_he_keys:
                        add_text(seg_he, l.get(key), hebrew=True)
                    for key in EN_KEYS:
                        add_text(seg_en, l.get(key), hebrew=False)
                    commentary = l.get('commentary')
                    if isinstance(commentary, dict):
                        add_text(seg_he, commentary.get('he_nikud') or commentary.get('he'), hebrew=True)
                        add_text(seg_en, commentary.get('en'), hebrew=False)

        # PNC flat format: seg.beginner.he / .en, or direct string values.
        for level in LAYER_KEYS:
            l = seg.get(level)
            if isinstance(l, dict):
                add_text(seg_he, l.get('he_nikud') or l.get('he'), hebrew=True)
                for key in primary_he_keys:
                    add_text(seg_he, l.get(key), hebrew=True)
                for key in EN_KEYS:
                    add_text(seg_en, l.get(key), hebrew=False)
                commentary = l.get('commentary')
                if isinstance(commentary, dict):
                    add_text(seg_he, commentary.get('he_nikud') or commentary.get('he'), hebrew=True)
                    add_text(seg_en, commentary.get('en'), hebrew=False)
            elif isinstance(l, str):
                add_text(seg_en, l, hebrew=False)

        he_segment = ' '.join(seg_he)
        en_segment = ' '.join(seg_en)
        en_match = re.match(r'^\s*(\d{1,3})\s*[.\-:)]', en_segment)
        token = (he_segment.strip().split(' ', 1)[0] if he_segment.strip() else '')
        token = re.sub(r'[״׳"\']', '', token)
        he_number = sum(HEBREW_NUMERALS.get(ch, 0) for ch in token) if token and len(token) <= 4 and all(ch in HEBREW_NUMERALS for ch in token) else 0
        candidate = int(en_match.group(1)) if en_match else he_number
        if candidate and ((section == 0 and candidate == 1) or candidate in (section, section + 1)):
            section = candidate
        if data.get('qualifiedReviewedProjection') is True:
            section = seg['siman']
        dom_index = seg.get('index', position)
        segment_map.append([dom_index, section or dom_index, he_cursor, he_cursor + len(he_segment), en_cursor, en_cursor + len(en_segment)])
        all_he.extend(seg_he)
        all_en.extend(seg_en)
        if he_segment: he_cursor += len(he_segment) + 1
        if en_segment: en_cursor += len(en_segment) + 1

    return '\n\n'.join(all_he), '\n\n'.join(all_en), segment_map

# Collect all JSON files
json_files = []
for book_dir in sorted(READER_DIR.iterdir()):
    if not book_dir.is_dir():
        continue
    
    # likutay-halachos: halacha-*.json are the canonical documents the reader
    # serves; torah-*.json are legacy/alternate copies and must never be
    # indexed (they duplicate content and break the 600-halacha search guard).
    skip_legacy = book_dir.name == 'likutay-halachos'

    # Root-level JSONs
    for f in sorted(book_dir.glob('*.json')):
        if f.name != 'index.json' and not (skip_legacy and f.name.startswith('torah-')):
            json_files.append(f)

    # Nested part directories (up to 2 levels deep)
    for sub_dir in sorted(book_dir.iterdir()):
        if sub_dir.is_dir() and not sub_dir.name.startswith('.'):
            for f in sorted(sub_dir.glob('*.json')):
                if f.name != 'index.json' and not (skip_legacy and f.name.startswith('torah-')):
                    json_files.append(f)
            # Deeper nesting
            for inner_dir in sorted(sub_dir.iterdir()):
                if inner_dir.is_dir() and not inner_dir.name.startswith('.'):
                    for f in sorted(inner_dir.glob('*.json')):
                        if f.name != 'index.json' and not (skip_legacy and f.name.startswith('torah-')):
                            json_files.append(f)

he_index = []
en_index = []
total_he_bytes = 0
total_en_bytes = 0
skipped = 0

aitzoas_edition = None
# Filter before route discovery can open a collision operand.
json_files = [p for p in json_files if not is_aitzoas_archive(p, READER_DIR)]
routed_sources = discover_routed_sources(json_files, READER_DIR)
lh18_docs = {}
if lh18_wanted(Path('.'), (r.route for r in routed_sources)):
    discovered = {r.route: r.source for r in routed_sources if r.route in LH18_ROUTES}
    if discovered != {route: lh18_source_path(Path('.'), n) for route, n in LH18_ROUTES.items()}:
        raise ValueError('Volume 18 search route inventory or canonical storage path mismatch')
    lh18_docs = load_lh18_documents(Path('.'))
lh20_docs = load_lh20_documents(Path('.'), routed_sources)
lh10_docs = load_lh10_documents(Path('.'), routed_sources)
lh1213_docs = load_lh1213_documents(Path('.'), routed_sources)
lh11_docs = load_lh11_documents(Path('.'), routed_sources)
lh89_docs = load_lh89_documents(Path('.'), routed_sources)
publication_docs = {**lh1213_docs, **lh11_docs, **lh10_docs, **lh18_docs, **lh20_docs, **lh89_docs}
for routed in routed_sources:
    fpath = routed.source
    url = routed.route
    rel = fpath.relative_to(READER_DIR)
    parts = rel.parts
    book = parts[0] if parts else fpath.parent.name

    if url in publication_docs:
        doc = publication_docs[url]
        he_index.append(doc.light_document('he'))
        en_index.append(doc.light_document('en'))
        total_he_bytes += len(doc.he)
        total_en_bytes += len(doc.en)
        continue

    try:
        with open(fpath, 'r', encoding='utf-8') as f:
            data = json.load(f)
    except (json.JSONDecodeError, Exception):
        if is_aitzoas_source(fpath, READER_DIR) or is_wrapup_source(fpath, READER_DIR) or is_sichos291300_source(fpath, READER_DIR) or is_sichos301308_source(fpath, READER_DIR) or is_yimai_source(fpath, READER_DIR) or is_yereach_source(fpath, READER_DIR):
            raise  # current qualified source is never silently skipped
        skipped += 1
        continue
    if not isinstance(data, dict):
        if is_aitzoas_source(fpath, READER_DIR) or is_wrapup_source(fpath, READER_DIR) or is_sichos291300_source(fpath, READER_DIR) or is_sichos301308_source(fpath, READER_DIR) or is_yimai_source(fpath, READER_DIR) or is_yereach_source(fpath, READER_DIR):
            raise ValueError("Malformed current qualified projection")
        # Non-document JSON (schedules, maps, calendars, commentary files...)
        # carries no segments to index.
        skipped += 1
        continue
    
    if is_reviewed_source(fpath, READER_DIR):
        data = search_document(fpath, data)
    if is_alim_source(fpath, READER_DIR):
        data = alim_search_document(fpath, data)
    if is_wrapup_source(fpath, READER_DIR):
        data = wrapup_search_document(fpath, data)
    if is_sichos291300_source(fpath, READER_DIR):
        data = sichos291300_search_document(fpath, data)
        book = "sichos-haran"
    if is_sichos301308_source(fpath, READER_DIR):
        data = sichos301308_search_document(fpath, data)
        book = "sichos-haran"
    if is_yimai_source(fpath, READER_DIR):
        data = yimai_search_document(fpath, data)
        book = "yemei-hatlaos"
    if is_yereach_source(fpath, READER_DIR):
        data = yereach_search_document(fpath, data)
        book = "yereach-haeitanim"
    if is_aitzoas_source(fpath, READER_DIR):
        if aitzoas_edition is None:
            aitzoas_edition = load_aitzoas_edition(READER_DIR.resolve().parents[1])
        section = aitzoas_checked_section(aitzoas_edition, fpath, data, READER_DIR)
        if url != f"/reader/aitzoas-yeshuroas/1/{section}":
            raise ValueError("Qualified search route drift")
        he_text, en_text, segment_map = aitzoas_search_text(aitzoas_edition, section)
    else:
        he_text, en_text, segment_map = project_lh06_07(data, url) or extract_segments(data)
    if fpath.parent.name == 'chayey-moharan' and fpath.stem == 'hashmata-162':
        he_text = str(data.get('hashmata_he', '') or '').strip()
        en_text = '\n'.join(filter(None, [str(data.get('hashmata_en', '') or '').strip(), str(data.get('note', '') or '').strip()]))
    
    # Skip completely empty docs
    if not he_text and not en_text:
        continue
    
    title = data.get('title', '') or ''
    hebrew_title = data.get('hebrewTitle', '') or data.get('title', '') or ''
    if KABALA_BOOK_RE.fullmatch(book):
        work = kabala_titles[book]
        hebrew_title = f'{work} — {hebrew_title}' if hebrew_title != work else work
        title = hebrew_title
    if fpath.parent.name == 'chayey-moharan' and fpath.stem == 'hashmata-162':
        title = 'Hashmata 162 (Locked)'
        hebrew_title = data.get('label', '') or 'השמטה קס״ב'
    # ``url`` comes from the shared public-route policy. Legacy storage copies
    # have already been removed and all remaining collisions validated.
    # Shared metadata (included in both indexes)
    meta = {
        't': title[:200] if title else '',
        'h': hebrew_title[:200] if hebrew_title else '',
        'b': book[:50],
        'l': url[:200],
        'a': BOOK_SEARCH_ALIASES.get(book, 'Kabbalah Kabala ספרי קבלה' if KABALA_BOOK_RE.fullmatch(book) else ''),
    }
    
    # Hebrew index: x = Hebrew text, e = English snippet for display
    he_doc = dict(meta)
    he_doc['x'] = he_text
    he_doc['e'] = en_text[:500] if en_text else ''
    he_doc['m'] = segment_map
    he_index.append(he_doc)
    total_he_bytes += len(he_text)
    
    # English index: x = English text  
    en_doc = dict(meta)
    en_doc['x'] = en_text
    en_doc['e'] = en_text[:500] if en_text else ''
    en_index.append(en_doc)
    total_en_bytes += len(en_text)

# The standalone V20 teaching has no pre-existing Reader JSON carrier.
for doc in lh20_docs.values():
    if doc.source_path is None:
        he_index.append(doc.light_document('he'))
        en_index.append(doc.light_document('en'))
        total_he_bytes += len(doc.he)
        total_en_bytes += len(doc.en)


# Write Hebrew index
he_gz = OUT_DIR / 'light-search-index-he.json.gz'
with gzip.open(he_gz, 'wt', encoding='utf-8') as f:
    json.dump(he_index, f, ensure_ascii=False)

# Write English index
en_gz = OUT_DIR / 'light-search-index-en.json.gz'  
with gzip.open(en_gz, 'wt', encoding='utf-8') as f:
    json.dump(en_index, f, ensure_ascii=False)

# Also write combined index (for backwards compat / fallback)
combined = []
for hd, ed in zip(he_index, en_index):
    doc = dict(hd)
    x = hd['x']
    if ed['x']:
        if x:
            x += '\n\n'
        x += ed['x']
    doc['x'] = x
    combined.append(doc)

combined_gz = OUT_DIR / 'light-search-index.json.gz'
with gzip.open(combined_gz, 'wt', encoding='utf-8') as f:
    json.dump(combined, f, ensure_ascii=False)

# Stats
print(f'Files processed: {len(json_files)}, skipped: {skipped}')
print(f'Hebrew index: {len(he_index)} docs, {total_he_bytes//1024//1024}MB text, {he_gz.stat().st_size//1024//1024}MB gzipped')
print(f'English index: {len(en_index)} docs, {total_en_bytes//1024//1024}MB text, {en_gz.stat().st_size//1024//1024}MB gzipped')
print(f'Combined: {combined_gz.stat().st_size//1024//1024}MB gzipped')
print(f'Books: {len(set(d["b"] for d in he_index))}')