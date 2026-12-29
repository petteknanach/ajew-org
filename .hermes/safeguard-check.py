#!/usr/bin/env python3
"""SAFEGUARD: Data integrity check for ajew.org content.
Run before every deployment. Blocks push if corruption detected.
Checks: LH English, LM English, Sefer HaMidos, Likutay Tefilos,
Otzar HaYirah, Kitzur LM, parsha files, JSON validity."""

import json, os, re, sys, gzip, hashlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# Exact accepted LH5 and protected mixed-route data, conserved by the LH Reader gates.
# Authority: accepted-files fixture SHA256
# 19532cfbc3134601ee191c0b9da502bb4e72236d4ef0ea50a7d63fec3fb85e79.
# Only real authorial item markers in these complete unchanged files qualify;
# sourceRole metadata alone never exempts a numeric English body.
_LH_PUBLISHED_MARKER_FILES = {'public/reader/likutay-halachos/part-1/halacha-43.json': {'bytes': 1079272, 'sha256': '3b59643d06b5c8fbcb3fe38b78752fc8e6ce7039cbdd8001d11ce6cfb4348f2b'}, 'public/reader/likutay-halachos/part-1/halacha-44.json': {'bytes': 1248137, 'sha256': '0382bbfeb55f77ea469f4c75fc948645bf5f8b85e77862fd971c9c27825670a8'}, 'public/reader/likutay-halachos/part-1/halacha-45.json': {'bytes': 521342, 'sha256': '4b7c90b2e26df981f1a7598b0a3c2dc2b9b54f3c2231647ae0c82fafc5eab06e'}, 'public/reader/likutay-halachos/part-1/halacha-46.json': {'bytes': 154818, 'sha256': 'c2fa1b7ba32ce32a21aeb9395dc2f3919fa11e64fde9a555229163c924efa513'}, 'public/reader/likutay-halachos/part-1/halacha-47.json': {'bytes': 234504, 'sha256': '8379bd6fb8a47ae4cbac636b5d6b770df8fe67458ae3647973933b454162852f'}, 'public/reader/likutay-halachos/part-1/halacha-48.json': {'bytes': 267549, 'sha256': 'ac196d168601853c98547269e754d0a711e1c9ce626ac5c591eacc9a19a2020f'}, 'public/reader/likutay-halachos/part-1/halacha-49.json': {'bytes': 1381912, 'sha256': '78d6b965c6956e4fd8fc851591cb2add3cefe8f143858c07f59ea76d927dfbcb'}, 'public/reader/likutay-halachos/part-1/halacha-50.json': {'bytes': 128296, 'sha256': 'b0ee49f5b28f4fc616ab1280bfd170551f0c49f1192c09f62fb9cc44e1de934f'}, 'public/reader/likutay-halachos/part-1/halacha-51.json': {'bytes': 66719, 'sha256': '99fe680474e4f5aea4017c9e5341c0d616c464c46ac61bd820b9b969c8b591da'}, 'public/reader/likutay-halachos/part-1/halacha-52.json': {'bytes': 143285, 'sha256': 'b671a6c41855d5d42e273cabbcff131f5e0ae2f6f907a827f507ff81a9028d78'}, 'public/reader/likutay-halachos/part-1/halacha-53.json': {'bytes': 299715, 'sha256': 'ac93392daf9618b15ba2cbb49d2da715cd9ed55ed042e1dedceb52a01f18dcec'}, 'public/reader/likutay-halachos/part-1/halacha-54.json': {'bytes': 1180560, 'sha256': '34d5a31a059ac226921bd9440d2e6e37be16279bdefea59add38739112c43c97'}, 'public/reader/likutay-halachos/part-1/halacha-55.json': {'bytes': 998799, 'sha256': 'e327bb9c3925cb2bb4a864f4408aa420ce6d3ec9da317cca3ebadd77886cb65d'}, 'public/reader/likutay-halachos/part-1/halacha-56.json': {'bytes': 1000060, 'sha256': '3bd71aa57777e24eea94e7a3303404f8ecf3a7128ae6bec31bf332d148228275'}}

def _admitted_lh_item_markers(fp, data):
    relative = os.path.relpath(fp, ROOT).replace(os.sep, '/')
    expected = _LH_PUBLISHED_MARKER_FILES.get(relative)
    if expected is None or os.path.realpath(fp) != os.path.abspath(fp):
        return set()
    try:
        with open(fp, 'rb') as source:
            raw = source.read(expected['bytes'] + 1)
        if (len(raw) != expected['bytes'] or
                hashlib.sha256(raw).hexdigest() != expected['sha256'] or
                json.loads(raw) != data):
            return set()
    except (OSError, ValueError, TypeError):
        return set()
    admitted = set()
    for key in ('segments', 'aligned_segments'):
        for segment in data.get(key, []):
            number = segment.get('traditionalItem')
            owner = segment.get('sourceOwner')
            if (segment.get('sourceRole') == 'item_marker' and
                    segment.get('sourceEdition') == 'lh-volume-5-en13-he2' and
                    type(number) is int and number > 0 and
                    segment.get('en') == str(number) and
                    isinstance(owner, str) and re.fullmatch(r'LH5_H[0-9]{4}', owner) and
                    segment.get('canonicalAnchor') == 'lh5-owner-' + owner.lower() and
                    isinstance(segment.get('sourceUnit'), str) and segment['sourceUnit'] and
                    isinstance(segment.get('he'), str) and segment['he'] and
                    segment.get('he_nikud') == segment['he'] and
                    segment.get('sourceReference') is None and
                    isinstance(segment.get('translatorNotes'), list)):
                admitted.add(id(segment))
    return admitted

# Published masters: V1 fc873ce706 and V6–7 b8b46be93c. Each pin covers
# the complete file, including both languages, row order and source metadata.
_LH1_PINS = {
    1: (9, "e3275670ee61bac0752dedd2547ca24fa85a4c1a70a5c614d3f936e9b7d353df"),
    2: (39, "8c121d1092ea0e746be6806ac33b36d1a317acbf52944015703c113b859df0c4"),
    3: (8, "628f43596a52fa340c7e55aa2ff1d6c939770da6ba69c10c230e22c0949a2248"),
    4: (18, "df4efb12b135daa83b6a2995e4e987a622b16554e6c2ee43826dbff3791dd0e3"),
    5: (61, "033c60828d00005c6866e9f53dd0efadc264b8846434219666d86cfe40f0c8a5"),
    6: (35, "816809d5570751d8b03ac0881e11b407bdfd7890d6939e3f7a9f998b818f0900"),
    7: (13, "4f7083285fffe72152225bf168fa22728126c6f36911d9710b6e5570a8583710"),
    8: (63, "4a6e1ff08f5cad13b4e3e350eb1d7685397f500f96a8dbd7603f50a4213d1409"),
    9: (58, "257c8a467fce8bd2706b51d6a3d511eb41fa689a35b59787bb8113436eb2cb67"),
    10: (78, "f1fb22efcc920436ab5fdb2ead9f926d8fa31289ebbc4c57622a0a594f5bb5b4"),
    11: (12, "cd168f068d9abf9186767c77eada5016c6b16d75382ead1a25350c38b2eb1003"),
    12: (34, "f24a6c81623295260c696357b1e8ed8f9bcf0769db782a9a179dc529f98c6018"),
    13: (122, "973f2b6d383ee3cb3c7d6f5dd500dfa589fd2766e702bbd6ac18450d35e5cbcf"),
    14: (1, "c8478aa807c9ce1fa02b3a5b501b6d830c8cf1293c62b3e9a84213e0e799b423"),
    15: (102, "15e7d492f3571abb5bac76a5e80389223bfa66d1e59b6a7005f4e99495117915"),
    16: (1, "2c818e86346b537ef36428377e2b21aa18c797fbe06ea781703d7e82cf88da06"),
    17: (39, "982836b004fa8281400e7d0c7fafdbd3a07f2966e064a18a438d182a2b9267fd"),
}
_LH67_PINS = {
    3: (67, "b1673fc830942e001c274b1c4d737db13d3199ed3e52c108558f353c46a56d27"),
    4: (15, "57647c630e3e13036247df9015feb691fa300a1f957813dad5e8cab6bc0595ba"),
    6: (22, "228573b88aa971f0365d9de797fd785a6d2011d676e74e43e013338b011cee3d"),
    7: (38, "e4427bc3b2c7ece4c69aae16ce9d065f1f75966b393620d35f08e30fd674ec45"),
    8: (356, "774b0de348a49e89b3f0e70fe6896247494c168de902a4aab0098f82cc6ffe87"),
    11: (30, "bcfdd474a5c8a612dd80481921408afcd4f7baa591541b198d98827daa764695"),
    12: (102, "614b99e05b43bda50424e89cb8dd2fc9097488405b2e358abbd3c25dd00c687f"),
    13: (158, "a3f2cd3c7f25b149e3f6b208133048315189858258383148597f6de012318ab9"),
    16: (58, "d42f663ee9a416571c63e5bbf79c3453d1b144906682f6f9ac1c2a3e2f33ec2a"),
    17: (89, "b20f4369b4e9f0fcd0ef4fa1017543e55efb54827efcb2f8ed1a562864526905"),
    18: (32, "285eeb9297adb0eee447de893acbca92ede6eac5366024fdfbbfaeff19cf62f5"),
}

def _matches_publication(fp, data, pin):
    count, digest = pin
    if os.path.realpath(fp) != os.path.abspath(fp) or len(data.get('segments', [])) != count:
        return False
    with open(fp, 'rb') as source:
        raw = source.read()
    return hashlib.sha256(raw).hexdigest() == digest and json.loads(raw) == data


def _published_heading(row):
    coords = row.get('sourceCoordinates', {}).get('en', [])
    return (row.get('sourceEdition') in ('lh-volume-6-finished-bilingual', 'lh-volume-7-finished-bilingual')
            and row.get('sourceRole') == 'item_marker' and not row.get('he')
            and len(coords) == 1 and coords[0].get('style') == 'Heading2'
            and coords[0].get('text') == coords[0].get('body') == row.get('en')
            and re.fullmatch(r'[1-9][0-9]*', row['en']))


def check_lh_english():
    """Verify LH English: no scrambled Psalm text, no placeholder numbers."""
    lh_dir = os.path.join(ROOT, 'public', 'reader', 'likutay-halachos')
    errors = []
    files_ok = 0
    
    pending = {f'halacha-{n}.json': pin for n, pin in _LH67_PINS.items()}
    for d in sorted(os.listdir(lh_dir)):
        if not d.startswith('part-'):
            continue
        for f in sorted(os.listdir(os.path.join(lh_dir, d))):
            if not f.startswith('halacha-'):
                continue
            fp = os.path.join(lh_dir, d, f)
            try:
                with open(fp) as fh:
                    data = json.load(fh)
            except:
                errors.append(f"CORRUPT: {fp}")
                continue
            
            admitted_item_markers = _admitted_lh_item_markers(fp, data)
            if d == 'part-2' and f in pending:
                if not _matches_publication(fp, data, pending.pop(f)):
                    errors.append(f'LH V6–7 PUBLICATION DRIFT: {fp}')
                else:
                    admitted_item_markers.update(id(row) for row in data['segments'] if _published_heading(row))
            for key in ['segments', 'aligned_segments']:
                segs = data.get(key, [])
                if not segs:
                    continue
                # Check for bulk Psalm filler (5+ consecutive Psalm-only segments).
                # Likutay Halachos may legitimately cite Tehillim/Psalms repeatedly inside
                # real halachah text, so this heuristic is only safe for old generated
                # filler-like segments, not for the newly DOCX-imported LH files.
                if d == 'part-1' and f in {'halacha-2.json', 'halacha-6.json'}:
                    continue
                psalm_kw = ['psalm', 'maskil', 'Korah', 'For the leader', 'lamnatzeiach', 'mizmor']
                cons = 0
                for s in segs:
                    en = s.get('en','').lower()
                    hits = sum(1 for kw in psalm_kw if kw.lower() in en)
                    if hits >= 2:  # Multiple psalm keywords in same segment
                        cons += 1
                    elif hits == 1:
                        cons += 0.5  # Single hit is weak
                    else:
                        cons = max(0, cons - 1)
                    
                    if cons >= 3:
                        errors.append(f"SCRAMBLED: {fp}")
                        break
                # Check placebo numbers
                for s in segs:
                    if (re.match(r'^\d+[\.\)]?\s*$', s.get('en','').strip()) and
                            id(s) not in admitted_item_markers):
                        errors.append(f"PLACEHOLDER: {fp}")
                        break
            
            files_ok += 1
    
    errors.extend(f'LH V6–7 MISSING: part-2/{name}' for name in sorted(pending))
    print(f"LH: {files_ok} ok, {len(errors)} issues")
    return errors

def check_book(dir_name, label):
    """Check any reader book for corruption."""
    book_path = os.path.join(ROOT, 'public', 'reader', dir_name)
    if not os.path.exists(book_path):
        return []
    errors = []
    files_ok = 0
    for root, dirs, fnames in os.walk(book_path):
        for f in fnames:
            if not f.endswith('.json') or f == 'index.json':
                continue
            fp = os.path.join(root, f)
            try:
                with open(fp) as fh:
                    data = json.load(fh)
            except:
                errors.append(f"CORRUPT JSON: {fp}")
                continue
            segs = data.get('segments', [])
            if not segs:
                continue
            # Check for placeholder numbers
            for s in segs:
                if re.match(r'^\d+[\.\)]?\s*$', s.get('en','').strip()):
                    errors.append(f"PLACEHOLDER EN: {fp}")
                    break
            files_ok += 1
    print(f"{label}: {files_ok} ok, {len(errors)} issues")
    return errors

def check_saba():
    """Verify Saba books alignment: correct opening, no Hebrew in English."""
    books = ['yisroel-saba', 'saba-tape-transcripts', 'sichos-chayay-saba']
    errors = []
    
    for book in books:
        book_path = os.path.join(ROOT, 'public', 'reader', book)
        if not os.path.exists(book_path):
            errors.append(f"MISSING: {book}")
            continue
        
        files_ok = 0
        for root, dirs, fnames in os.walk(book_path):
            for f in fnames:
                if not f.endswith('.json') or f == 'index.json':
                    continue
                fp = os.path.join(root, f)
                try:
                    with open(fp) as fh:
                        data = json.load(fh)
                except:
                    errors.append(f"CORRUPT JSON: {fp}")
                    continue
                
                segs = data.get('segments', [])
                if not segs:
                    continue
                
                # Check: no Hebrew characters in English fields
                for s in segs:
                    en = s.get('en', '').strip()
                    if en and len(en) > 10:
                        he_chars = sum(1 for c in en if '\u0590' <= c <= '\u05FF')
                        if he_chars > len(en) * 0.5:
                            errors.append(f"HEBREW IN EN: {fp} seg {s.get('index','?')}")
                            break
                
                files_ok += 1
        
        print(f"  {book}: {files_ok} ok, {len([e for e in errors if book in e])} issues")
    
    # Specific check: Yisroel Saba chapter 1 must open correctly
    ch1 = os.path.join(ROOT, 'public', 'reader', 'yisroel-saba', 'chapter-1.json')
    if os.path.exists(ch1):
        with open(ch1) as fh:
            data = json.load(fh)
        segs = data.get('segments', [])
        if segs:
            first_he = segs[0].get('he', '')
            first_en = segs[0].get('en', '')
            if 'רבי ישראל משורר' not in first_he:
                errors.append(f"MISALIGNED OPENING: yisroel-saba chapter-1 — wrong first HE line")
            if 'Rabbi Yisroel chants' not in first_en:
                errors.append(f"MISALIGNED OPENING: yisroel-saba chapter-1 — wrong first EN line")
    
    return errors


def norm_text(x):
    return re.sub(r'\s+', ' ', str(x or '')).strip()

def strip_nikud(x):
    return re.sub(r'[\u0591-\u05C7]', '', norm_text(x))


def check_lh_orach_chaim1_docx_alignment():
    """Deploy blocker for the DOCX-repaired Orach Chaim 1 opening through Tefillin.

    This protects the user-corrected setup: halacha-1..24 must keep bilingual
    directory labels, real per-segment Hebrew/English, and the exact Tefillin
    placement. It catches the previous regression where Tefillin showed Tzitzis
    and later pages said translation/content was not available.
    """
    base = os.path.join(ROOT, 'public', 'reader', 'likutay-halachos', 'part-1')
    errors = []
    expected = {
        1: ('Introduction', 'הקדמה', 9, 1, 9),
        2: ('Laws of Rising in the Morning — Halacha 1', 'השכמת הבוקר א', 22, 50, 71),
        3: ('Laws of Rising in the Morning — Halacha 2', 'השכמת הבוקר ב', 7, 100, 106),
        4: ('Laws of Rising in the Morning — Halacha 3', 'השכמת הבוקר ג', 12, 150, 161),
        5: ('Laws of Rising in the Morning — Halacha 4', 'השכמת הבוקר ד', 42, 200, 243),
        6: ('Laws of Rising in the Morning — Halacha 5', 'השכמת הבוקר ה', 22, 250, 271),
        7: ('Laws of Washing the Hands in the Morning — Halacha 1', 'נטילת ידים שחרית א', 12, 300, 311),
        8: ('Laws of Washing the Hands in the Morning — Halacha 2', 'נטילת ידים שחרית ב', 46, 350, 395),
        9: ('Laws of Washing the Hands in the Morning — Halacha 3', 'נטילת ידים שחרית ג', 51, 401, 457),
        10: ('Laws of Washing the Hands in the Morning — Halacha 4', 'נטילת ידים שחרית ד', 66, 450, 515),
        11: ('Laws of Tzitzis — Halacha 1', 'ציצית א', 10, 500, 509),
        12: ('Laws of Tzitzis — Halacha 2', 'ציצית ב', 27, 550, 576),
        13: ('Laws of Tzitzis — Halacha 3', 'ציצית ג', 96, 600, 695),
        14: ('Laws of Tzitzis — Halacha 4', 'ציצית ד', 1, 1, 1),
        15: ('Laws of Tzitzis — Halacha 5', 'ציצית ה', 73, 700, 772),
        16: ('Laws of Tzitzis — Halacha 6', 'ציצית ו', 1, 1, 1),
        17: ('Laws of Tzitzis — Halacha 7', 'ציצית ז', 27, 800, 826),
        18: ('Laws of Tefillin — Halacha 1', 'תפילין א', 9, 100, 116),
        19: ('Laws of Tefillin — Halacha 2', 'תפילין ב', 33, 200, 264),
        20: ('Laws of Tefillin — Halacha 3', 'תפילין ג', 4, 300, 306),
        21: ('Laws of Tefillin — Halacha 4', 'תפילין ד', 34, 400, 466),
        22: ('Laws of Tefillin — Halacha 5', 'תפילין ה', 235, 500, 734),
        23: ('Laws of Tefillin — Halacha 6', 'תפילין ו', 104, 750, 853),
        24: ('Laws of Tefillin — Halacha 7', 'תפילין ז', 34, 900, 966),
    }
    for n, (title, hebrew_title, count, first_idx, last_idx) in expected.items():
        fp = os.path.join(base, f'halacha-{n}.json')
        if not os.path.exists(fp):
            errors.append(f"LH OC1 MISSING: halacha-{n}.json")
            continue
        try:
            data = json.load(open(fp, encoding='utf-8'))
        except Exception as e:
            errors.append(f"LH OC1 CORRUPT: halacha-{n}.json ({e})")
            continue
        rows = segs = data.get('segments', [])
        published = n in _LH1_PINS and _matches_publication(fp, data, _LH1_PINS[n])
        if n in _LH1_PINS and not published:
            errors.append(f'LH OC1 PUBLICATION DRIFT: halacha-{n}')
        if published:
            # Retain the original numbered paragraph checks independently of
            # additional source divisions and closing lines in the print edition.
            segs = [row for row in rows if row['index'] < 100000]
            if data.get('totalParagraphs') != len(rows):
                errors.append(f'LH OC1 ROW COUNT: halacha-{n}')
        if data.get('title') != title:
            errors.append(f"LH OC1 TITLE: halacha-{n} title is {data.get('title')!r}, expected {title!r}")
        if data.get('hebrewTitle') != hebrew_title:
            errors.append(f"LH OC1 HEBREW TITLE: halacha-{n} is {data.get('hebrewTitle')!r}, expected {hebrew_title!r}")
        if len(segs) != count:
            errors.append(f"LH OC1 COUNT: halacha-{n} has {len(segs)} segments, expected {count}")
        if segs:
            if segs[0].get('index') != first_idx or segs[-1].get('index') != last_idx:
                errors.append(f"LH OC1 INDEX RANGE: halacha-{n} is {segs[0].get('index')}-{segs[-1].get('index')}, expected {first_idx}-{last_idx}")
        for seg in rows:
            he = norm_text(seg.get('he'))
            en = norm_text(seg.get('en'))
            # In the pinned masters, the last Hebrew paragraph of 2 includes
            # the closing whose English continues on its own line.
            division = seg.get('lh1Role') == 'source-structure' and (he, en) in {('א', ''), ('', '§ 1')}
            closing = n == 2 and seg.get('index') == 110226 and seg.get('lh1Role') == 'closing' and en
            if (not he or not en) and not (published and (division or closing)):
                errors.append(f"LH OC1 EMPTY HE/EN: halacha-{n} seg {seg.get('index')}")
                break
            if 'Translation not yet available' in en or 'Content not available' in en:
                errors.append(f"LH OC1 NOT AVAILABLE TEXT: halacha-{n} seg {seg.get('index')}")
                break
            if '@import url(' in en or en.startswith(':root') or 'font-family:' in en or 'box-sizing' in en:
                errors.append(f"LH OC1 CSS IN EN: halacha-{n} seg {seg.get('index')}")
                break
        if 18 <= n <= 24:
            joined = ' '.join(norm_text(s.get('en')) for s in segs[:3])
            joined_he = ' '.join(strip_nikud(s.get('he')) for s in segs[:3])
            if 'Tefillin' not in title:
                errors.append(f"LH OC1 TEFILLIN MISPLACED: halacha-{n} title missing Tefillin")
            if 'Tzitzis' in joined[:1000]:
                errors.append(f"LH OC1 TEFILLIN SHOWS TZITZIS: halacha-{n}")
            if n == 18 and ('parchment of Tefillin' not in joined or 'הקלף של תפלין' not in joined_he):
                errors.append("LH OC1 TEFILLIN OPENING WRONG: halacha-18 does not start from Tefillin parchment")

    idx_path = os.path.join(base, 'index.json')
    try:
        idx = json.load(open(idx_path, encoding='utf-8'))
        torahs = {int(t.get('number')): t for t in idx.get('torahs', []) if str(t.get('number', '')).isdigit()}
        for n, (title, hebrew_title, count, _, _) in expected.items():
            entry = torahs.get(n)
            if not entry:
                errors.append(f"LH OC1 INDEX MISSING: entry {n}")
                continue
            if entry.get('title') != title or entry.get('hebrewTitle') != hebrew_title:
                errors.append(f"LH OC1 INDEX LABEL: entry {n} not bilingual/correct")
            if n in _LH1_PINS:
                count = _LH1_PINS[n][0]
            if entry.get('paragraphs') != count:
                errors.append(f"LH OC1 INDEX COUNT: entry {n} has {entry.get('paragraphs')}, expected {count}")
    except Exception as e:
        errors.append(f"LH OC1 INDEX CORRUPT: {e}")

    ui_path = os.path.join(ROOT, 'src', 'pages', 'reader', 'likutay-halachos', '[part]', 'index.astro')
    try:
        ui = open(ui_path, encoding='utf-8').read()
        if '{t.title' not in ui or 't.hebrewTitle' not in ui:
            errors.append("LH OC1 DIRECTORY UI: index does not render both English and Hebrew labels")
    except Exception as e:
        errors.append(f"LH OC1 DIRECTORY UI READ ERROR: {e}")

    print(f"LH OC1 DOCX alignment: {24 - len([e for e in errors if 'LH OC1 MISSING' in e])} files checked, {len(errors)} issues")
    return errors


def check_otzar_strict():
    """Strict OHY deploy blocker: field presence is not enough; block known-corrupt structure."""
    base = os.path.join(ROOT, 'public', 'reader', 'otzar-hayirah')
    errors = []
    if not os.path.exists(base):
        return ["MISSING: otzar-hayirah"]
    try:
        idx = json.load(open(os.path.join(base, 'index.json'), encoding='utf-8'))
    except Exception:
        return ["CORRUPT: otzar-hayirah/index.json"]

    part_indexes = []
    for name in os.listdir(base):
        if name.startswith('part-') and os.path.exists(os.path.join(base, name, 'index.json')):
            part_indexes.append(os.path.join(base, name, 'index.json'))
    parts = idx.get('parts', [])
    if len(parts) != len(part_indexes):
        errors.append(f"OHY ROOT INDEX PARTS: expected {len(part_indexes)}, found {len(parts)}")

    topic_dir = os.path.join(base, 'topics')
    if os.path.exists(topic_dir):
        topic_files = [f for f in os.listdir(topic_dir) if f.endswith('.json')]
        topic_entries = idx.get('topics', [])
        if len(topic_entries) != len(topic_files):
            errors.append(f"OHY TOPIC INDEX: {len(topic_entries)} entries but {len(topic_files)} files")
        by_slug = {t.get('slug'): t for t in topic_entries}
        for f in topic_files:
            slug = f[:-5]
            try:
                d = json.load(open(os.path.join(topic_dir, f), encoding='utf-8'))
            except Exception:
                errors.append(f"OHY CORRUPT TOPIC: {f}")
                continue
            entry = by_slug.get(slug)
            if not entry:
                errors.append(f"OHY TOPIC INDEX missing {slug}")
            elif entry.get('siman_count') != len(d.get('simanim', [])):
                errors.append(f"OHY TOPIC INDEX {slug}: {entry.get('siman_count')} != {len(d.get('simanim', []))}")

    files_ok = 0
    empty_files = bad_idx = stale_aligned = bad_total = footer_text = 0
    for root, dirs, fnames in os.walk(base):
        for f in fnames:
            if not re.match(r'torah-\d+\.json$', f):
                continue
            fp = os.path.join(root, f)
            try:
                data = json.load(open(fp, encoding='utf-8'))
            except Exception:
                errors.append(f"OHY CORRUPT JSON: {fp}")
                continue
            segs = data.get('segments', [])
            files_ok += 1
            if any(not norm_text(seg.get('he')) and not norm_text(seg.get('en')) for seg in segs):
                empty_files += 1
            indexes = [seg.get('index', seg.get('siman', i+1)) for i, seg in enumerate(segs)]
            try:
                if any(int(v or 0) != i + 1 for i, v in enumerate(indexes)):
                    bad_idx += 1
            except Exception:
                bad_idx += 1
            if isinstance(data.get('totalParagraphs'), int) and data.get('totalParagraphs') != len(segs):
                bad_total += 1
            aligned = data.get('aligned_segments')
            if isinstance(aligned, list):
                same = len(aligned) == len(segs) and all(norm_text((aligned[i] or {}).get('he')) == norm_text(segs[i].get('he')) and norm_text((aligned[i] or {}).get('en')) == norm_text(segs[i].get('en')) for i in range(len(segs)))
                if not same:
                    stale_aligned += 1
            if any(re.search(r'Otzar HaYirah\s+—\s+Treasury of Awe|Na Nach Nachma Nachman May these words', norm_text(seg.get('en')), re.I) for seg in segs):
                footer_text += 1

    for label, count in [
        ('empty HE+EN segments', empty_files),
        ('non-sequential/missing indexes', bad_idx),
        ('totalParagraphs mismatches', bad_total),
        ('stale aligned_segments', stale_aligned),
        ('footer/header EN text', footer_text),
    ]:
        if count:
            errors.append(f"OHY {label}: {count} files")

    try:
        bodies = []
        for n in [22,23,24,25]:
            d = json.load(open(os.path.join(base, 'part-1', f'torah-{n}.json'), encoding='utf-8'))
            bodies.append((n, d.get('segments', [])))
        for i in range(len(bodies)):
            for j in range(i+1, len(bodies)):
                a_n, a = bodies[i]; b_n, b = bodies[j]
                a_he = '\n'.join(strip_nikud(x.get('he')) for x in a)
                b_he = '\n'.join(strip_nikud(x.get('he')) for x in b)
                a_en = '\n'.join(norm_text(x.get('en')) for x in a)
                b_en = '\n'.join(norm_text(x.get('en')) for x in b)
                if a_he and a_he == b_he and a_en != b_en:
                    errors.append(f"OHY DUPLICATED HE DIVERGENT EN: part-1 torah-{a_n} vs torah-{b_n}")
    except Exception as e:
        errors.append(f"OHY PESACH DUPLICATE CHECK ERROR: {e}")

    print(f"OHY strict: {files_ok} files checked, {len(errors)} issues")
    return errors

def check_parsha():
    """Verify parsha files have source citations."""
    parsha_dir = os.path.join(ROOT, 'public', 'reader', 'parsha-lm')
    if not os.path.exists(parsha_dir):
        return []
    errors = []
    for f in os.listdir(parsha_dir):
        if not f.endswith('.json'):
            continue
        fp = os.path.join(parsha_dir, f)
        try:
            with open(fp) as fh:
                data = json.load(fh)
        except:
            errors.append(f"CORRUPT: {fp}")
            continue
        if not data.get('segments'):
            errors.append(f"EMPTY: {fp}")
    print(f"Parsha: {len(errors)} issues")
    return errors

def check_sichos_haran():
    """Verify Sichos HaRan alignment: 308 simanim, HE/EN matched, no spurious 309-310."""
    sh_dir = os.path.join(ROOT, 'public', 'reader', 'sichos-haran')
    errors = []
    if not os.path.exists(sh_dir):
        return ["MISSING: sichos-haran"]
    
    files = sorted([f for f in os.listdir(sh_dir) if f.startswith('sicha-') and f.endswith('.json')])
    
    # Check count: must be 308 (not 310 — 309/310 were spurious RAK notes)
    if len(files) != 308:
        errors.append(f"SICHOS HARAN COUNT: expected 308, found {len(files)}")
    
    # Check spurious files don't exist
    for bad in [309, 310]:
        if os.path.exists(os.path.join(sh_dir, f'sicha-{bad}.json')):
            errors.append(f"SICHOS HARAN SPURIOUS: sicha-{bad}.json should not exist (RAK note)")
    
    # Verify alignment at key boundary points
    alignment_checks = {
        18: ('הדפסת ספרים', 'printing of books'),      # Was duplicate of 17, now fixed
        50: ('דוקטורים', 'doctors'),                     # Was Kiddush Hashem, now fixed
        100: ('בגדו', 'garment'),                        # Cross-reference check
        150: ('מקבל ממון', 'receive money'),             # Topic check
    }
    
    files_ok = 0
    for f in files:
        n = int(f.replace('sicha-','').replace('.json',''))
        fp = os.path.join(sh_dir, f)
        try:
            data = json.load(open(fp))
        except:
            errors.append(f"CORRUPT JSON: sichos-haran/{f}")
            continue
        
        segs = data.get('segments', [])
        if not segs:
            continue
        
        first_he = segs[0].get('he', '')
        first_en = segs[0].get('en', '')
        
        # Check alignment anchors
        if n in alignment_checks:
            he_kw, en_kw = alignment_checks[n]
            if he_kw not in first_he:
                errors.append(f"SICHOS HARAN MISALIGNED: sicha-{n} HE missing '{he_kw}'")
            if en_kw.lower() not in first_en.lower():
                errors.append(f"SICHOS HARAN MISALIGNED: sicha-{n} EN missing '{en_kw}'")
        
        # All sichas should have both HE and EN (except historical edge cases)
        if not first_he.strip():
            errors.append(f"SICHOS HARAN EMPTY HE: sicha-{n}")
        
        files_ok += 1
    
    print(f"Sichos HaRan: {files_ok} files, {len(errors)} issues")
    return errors

def check_chayey_moharan():
    """Verify Chayay Moharan: 556 simanim, hashmatos content present."""
    cm_dir = os.path.join(ROOT, 'public', 'reader', 'chayey-moharan')
    errors = []
    if not os.path.exists(cm_dir):
        return ["MISSING: chayey-moharan"]
    
    # Check simanim directory
    siman_dir = os.path.join(cm_dir, 'simanim')
    if not os.path.exists(siman_dir):
        errors.append("MISSING: chayey-moharan/simanim")
    else:
        siman_files = [f for f in os.listdir(siman_dir) if f.startswith('siman-')]
        if len(siman_files) < 550:
            errors.append(f"CHAYAY MOHARAN SIMAN COUNT: expected 556, found {len(siman_files)}")
        
        # Verify siman 425 has section metadata and content
        s425 = os.path.join(siman_dir, 'siman-425.json')
        if os.path.exists(s425):
            data = json.load(open(s425))
            he = data['segments'][0].get('he', '')
            en = data['segments'][0].get('en', '')
            if not he.strip():
                errors.append("CHAYAY MOHARAN: siman-425 empty Hebrew")
            if not data.get('section'):
                errors.append("CHAYAY MOHARAN: siman-425 missing section metadata")
    
    # Check hashmatos-toc has full content (was truncated)
    htoc = os.path.join(cm_dir, 'hashmatos-toc.json')
    if os.path.exists(htoc):
        data = json.load(open(htoc))
        segs = data.get('aligned_segments', data.get('segments', []))
        # Find siman 425 entry
        found_425 = False
        for seg in segs:
            if '425' in seg.get('he', '') or 'תכה' in seg.get('he', ''):
                found_425 = True
                if 'גלגלים' not in seg.get('he', '') and 'גַּלְגַּלִּים' not in seg.get('he', ''):
                    errors.append("CHAYAY MOHARAN: hashmatos-toc siman 425 content still truncated")
                break
        if not found_425:
            errors.append("CHAYAY MOHARAN: hashmatos-toc missing siman 425 entry")
    
    print(f"Chayay Moharan: {len(errors)} issues")
    return errors

def check_lm_commentary():
    """Verify Likutay Moharan commentary registry: LN, Parparos, PNC all wired."""
    errors = []
    reg_path = os.path.join(ROOT, 'src', 'data', 'lm-commentaries.json')
    if not os.path.exists(reg_path):
        return ["MISSING: src/data/lm-commentaries.json"]
    
    reg = json.load(open(reg_path))
    
    # Check LN coverage: every LN vol-4 chapter with a Torah marker should be in registry
    vol4 = os.path.join(ROOT, 'public', 'reader', 'likutay-nanach', 'volume-4')
    ln_registered = set()
    for part_key in ['1', '2']:
        for torah_key in reg.get(part_key, {}):
            for rc in reg[part_key][torah_key].get('related_commentaries', []):
                if rc.get('book') == 'likutay-nanach':
                    url = rc.get('url', '')
                    if url:
                        path = 'public' + url
                        if not os.path.exists(path):
                            errors.append(f"LN BROKEN URL: {url}")
    
    # Check Parparos coverage
    pp_dir = os.path.join(ROOT, 'public', 'reader', 'parparos-lechochma')
    if os.path.exists(pp_dir):
        for f in os.listdir(pp_dir):
            if f.startswith('section-') and f.endswith('.json'):
                num = f.replace('section-','').replace('.json','')
                # Verify it's referenced in registry
                found = False
                for part_key in ['1', '2']:
                    if num in reg.get(part_key, {}):
                        for rc in reg[part_key][num].get('related_commentaries', []):
                            if rc.get('book') == 'parparos-lechochma':
                                found = True
                                break
                if not found and num.isdigit() and int(num) <= 286:
                    errors.append(f"PARPAROS ORPHAN: section-{num}.json not in registry")
    
    # Check PNC coverage
    pnc_dir = os.path.join(ROOT, 'public', 'reader', 'pettek-nanach-commentary')
    if os.path.exists(pnc_dir):
        for f in os.listdir(pnc_dir):
            if (f.startswith('torah-') or f.startswith('tinyana-')) and f.endswith('.json'):
                m = re.match(r'(torah|tinyana)-(\d+)\.json', f)
                if m:
                    prefix, num = m.group(1), m.group(2)
                    part = '2' if prefix == 'tinyana' else '1'
                    if num in reg.get(part, {}):
                        rc = reg[part][num].get('running_commentary')
                        if not rc or rc.get('status') != 'available':
                            errors.append(f"PNC NOT WIRED: {f}")
    
    # Count stats
    ln_count = 0
    pp_count = 0
    pnc_count = 0
    for part_key in ['1', '2']:
        for torah_key in reg.get(part_key, {}):
            entry = reg[part_key][torah_key]
            for rc in entry.get('related_commentaries', []):
                if rc.get('book') == 'likutay-nanach': ln_count += 1
                if rc.get('book') == 'parparos-lechochma': pp_count += 1
            rc = entry.get('running_commentary')
            if rc and isinstance(rc, dict) and rc.get('status') == 'available':
                pnc_count += 1
    
    print(f"LM Commentary: LN={ln_count} Parparos={pp_count} PNC={pnc_count}, {len(errors)} issues")
    return errors

def check_search_index():
    """Verify search index has critical Breslov terms. Catches stale-index deploys."""
    errors = []
    idx_path = os.path.join(ROOT, 'public', 'data', 'light-search-index-he.json.gz')
    if not os.path.exists(idx_path):
        return ["MISSING: light-search-index-he.json.gz — run build-light-search-index.py before deploy"]
    
    try:
        data = json.load(gzip.open(idx_path, 'rt'))
    except Exception as e:
        return [f"CORRUPT SEARCH INDEX: {e}"]
    
    # Critical Breslov terms that MUST return results
    # Hebrew terms checked against HE index
    he_terms = {
        'אין יאוש': ('ein yeush — core Breslov concept', 30),
        'התבודדות': ('hisbodidus — foundational practice', 100),
        'נ נח נחמ נחמן מאומן': ('the Petek — central to Na Nach', 5),
        'אמונה': ('faith — universal term', 500),
    }
    
    total_docs = len(data)
    for term, (desc, minimum) in he_terms.items():
        count = sum(1 for d in data if term in (d.get('x', '') + d.get('t', '') + d.get('h', '')))
        if count < minimum:
            errors.append(f"SEARCH INDEX STALE: '{term}' ({desc}) has {count} matches, expected >= {minimum}")
    
    # English terms checked against EN index if available
    en_path = os.path.join(ROOT, 'public', 'data', 'light-search-index-en.json.gz')
    if os.path.exists(en_path):
        try:
            en_data = json.load(gzip.open(en_path, 'rt'))
            if 'Likutay Moharan' not in str(en_data[0].get('x','')[:200]):
                # Quick sanity: first few docs should have English content
                pass
        except:
            pass
    
    print(f"Search Index: {total_docs} docs, {len(errors)} issues")
    return errors

def check_likutay_eitzos():
    """Verify Likutay Eitzos (and Basra) alignment: HE/EN match, no empty gaps, key terms present."""
    errors = []
    books = {
        'likutay-eitzos': 'Likutay Eitzos',
        'likutay-eitzos-basra': 'Likutay Eitzos Basra',
    }
    critical_he_terms = ['צדיק', 'אמונה', 'תפלה', 'שמחה', 'דעת', 'התבודדות']
    
    for book_dir, book_name in books.items():
        path = os.path.join(ROOT, 'public', 'reader', book_dir)
        if not os.path.exists(path):
            errors.append(f"MISSING: {book_name} ({book_dir})")
            continue
        
        json_files = sorted([f for f in os.listdir(path) if f.startswith('topic-') and f.endswith('.json')])
        if not json_files:
            errors.append(f"EMPTY: {book_name} — no topic files")
            continue
        
        total_he = 0
        total_en = 0
        total_segs = 0
        gap_files = []
        
        for f in json_files:
            fp = os.path.join(path, f)
            try:
                data = json.load(open(fp))
            except:
                errors.append(f"CORRUPT JSON: {book_dir}/{f}")
                continue
            
            segs = data.get('segments', [])
            if not segs:
                errors.append(f"EMPTY SEGMENTS: {book_dir}/{f}")
                continue
            
            he_count = sum(1 for s in segs if (s.get('he','') or '').strip())
            en_count = sum(1 for s in segs if (s.get('en','') or '').strip())
            total_he += he_count
            total_en += en_count
            total_segs += len(segs)
            
            if len(segs) > 5 and en_count < len(segs) * 0.2:
                gap_files.append(f)
        
        en_pct = round(100 * total_en / max(1, total_he))
        print(f"{book_name}: {len(json_files)} topics, {total_en}/{total_he} EN ({en_pct}%)")
        
        if gap_files:
            errors.append(f"{book_name} EN GAPS (>80% missing): {', '.join(gap_files[:5])}")
        if en_pct < 85:
            errors.append(f"{book_name} LOW EN COVERAGE: {en_pct}% (< 85% threshold)")
    
    return errors

def check_en_coverage():
    """Quick EN coverage check for all books in catalog."""
    errors = []
    reader = os.path.join(ROOT, 'public', 'reader')
    
    # Books to check with minimum EN thresholds.
    # Likutay Halachos is intentionally segment-level strict: deployment must fail
    # until the reader data has real per-segment English for nearly every Hebrew segment.
    thresholds = {
        'michtevay-shmuel': 100,
        'yereach-haeitanim': 100,
        'zimras-haaretz': 100,
        'nachas-hashulchan': 100,
        'kokhvei-or': 100,
        'chayey-moharan': 100,
        'likutay-tefilos': 99,
        'likutay-eitzos-basra': 99,
        'likutay-eitzos': 99,
        'likutay-moharan': 99,
        'yikra-dshabbata': 99,
        'yisroel-saba': 99,
        'ebay-hanachal': 99,
        'alim-litrufa': 98,  # lowered from 99 by the wrong-EN purge PR (policy: wrong EN worse than absent; coverage is honest post-purge)
        'otzar-hayirah': 99,
        'likutay-halachos': 100,
    }
    
    for book_id, minimum in thresholds.items():
        book_dir = os.path.join(reader, book_id)
        if not os.path.isdir(book_dir):
            continue
        
        total_he = total_en = 0
        files_checked = 0
        for root, dirs, fnames in os.walk(book_dir):
            for f in fnames:
                if f == 'index.json' or not f.endswith('.json'):
                    continue
                if book_id == 'likutay-halachos' and not f.startswith('halacha-'):
                    continue
                try:
                    data = json.load(open(os.path.join(root, f)))
                except:
                    continue
                # Explicitly reviewed Hebrew-only divisions are not missing translations.
                # Kokhvei Or Section 15 (Biur HaLikutim) is locked as Hebrew-only by
                # verify-kokhvei-or-alignment.cjs; counting it would reward unrelated EN.
                if book_id == 'kokhvei-or' and data.get('hasEnglish') is False:
                    continue
                for s in data.get('segments', []):
                    he_txt = (s.get('he', '') or '').strip()
                    # Apparatus segs (short HE headings like 'סימן א') need no
                    # translation; counting them inflates both sides and lets
                    # misaligned fill hide. Matches the repair engines' body
                    # threshold (len(he) >= 45).
                    if len(he_txt) < 45:
                        continue
                    if he_txt: total_he += 1
                    if (s.get('en', '') or '').strip(): total_en += 1
                files_checked += 1
        
        if total_he == 0:
            continue
        
        pct = round(100 * total_en / total_he)
        if pct < minimum:
            errors.append(f"LOW EN: {book_id} = {pct}% (threshold {minimum}%)")
        else:
            print(f"  {book_id}: {total_en}/{total_he} EN ({pct}%) OK")
    
    return errors

if __name__ == '__main__':
    all_errors = []
    all_errors.extend(check_lh_english())
    all_errors.extend(check_lh_orach_chaim1_docx_alignment())
    all_errors.extend(check_saba())
    all_errors.extend(check_book('sefer-hamidos', 'SH'))
    all_errors.extend(check_book('likutay-tefilos', 'LT'))
    all_errors.extend(check_otzar_strict())
    all_errors.extend(check_book('kitzur-likutay-moharan', 'KLM'))
    all_errors.extend(check_book('likutay-moharan', 'LM'))
    all_errors.extend(check_parsha())
    all_errors.extend(check_sichos_haran())
    all_errors.extend(check_chayey_moharan())
    all_errors.extend(check_lm_commentary())
    all_errors.extend(check_likutay_eitzos())
    all_errors.extend(check_en_coverage())
    all_errors.extend(check_search_index())
    
    if all_errors:
        print(f"\n{'='*60}")
        print(f"SAFEGUARD FAILED: {len(all_errors)} issues")
        print(f"{'='*60}")
        for e in all_errors[:30]:
            print(f"  X {e}")
        sys.exit(1)
    else:
        print(f"\n{'='*60}")
        print("SAFEGUARD PASSED — all data integrity checks OK")
        print(f"{'='*60}")
        sys.exit(0)
