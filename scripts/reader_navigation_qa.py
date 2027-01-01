"""Definitions-only QA inverses for authenticated, reviewed export successors.

Never writes outputs, invokes a producer, or imports its projection helpers.
Authenticate the complete actual bodies and independent source projection FIRST;
then expose exact predecessor bytes to the inherited conservation predicates.
"""
from __future__ import annotations
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BANK = ROOT / 'scripts/fixtures/reader-navigation-historical-inverse.json'
BANK_SHA256 = 'b91d66e4bb1f6e0d98c4d1f8e61fd61980e2868aaf483851cee7345c50db1d3a'
PRODUCER_SHA256 = '53706de26a3627c5258835dfb363864cf217d47a26a4297e8adc1f1016703d81'
HELPER_SHA256 = 'da4dcb39af22834ed6aa716c7acedc4c4ca3fef4d372eb56422f45580d72d652'
FORMATS = ('index.json', 'index.txt', 'index.md', 'index.html')
DOCUMENT_FIELDS = ('author', 'hebrewAuthor', 'license', 'source', 'sourceRef', 'notes', 'sourceNotes', 'methodology', 'layerAvailability', 'superReaderCoverageNote')


def require(value, message):
    if not value:
        raise ValueError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def before_lh11_export(current):
    """Remove only the authenticated Volume 11 insertion blocks."""
    if sha(current) != '710af46cc4117547edb27e258d33111481aa7961377ab0c4a57dc862b7d2e1c8':
        return current
    for indent, label in ((4, b'edition preflight'), (4, b'entries'), (8, b'section writer'), (4, b'labels')):
        start = b' ' * indent + b'# BEGIN Volume 11 ' + label + b'\n'
        end = b' ' * indent + b'# END Volume 11 ' + label + b'\n'
        require(current.count(start) == current.count(end) == 1, 'Volume 11 unique producer edit')
        a, b = current.index(start), current.index(end)
        require(a < b, 'Volume 11 producer edit order')
        current = current[:a] + current[b + len(end):]
    require(sha(current) == '6e6bc824fe58295b84140a93056b172c38727880429f2caeaec4893330eabb3f', 'Volume 11 complete producer inverse')
    return current


def before_lh10_export(current):
    """Undo the four insertion-only hunks of the reviewed Volume 10 producer."""
    if sha(current) != '6e6bc824fe58295b84140a93056b172c38727880429f2caeaec4893330eabb3f':
        return current
    # Byte intervals in the authenticated successor: preflight, entries,
    # section writer and final labels, in reverse order to retain offsets.
    for start, length in reversed(((30251, 252), (30689, 22), (30833, 598), (37316, 332))):
        current = current[:start] + current[start + length:]
    require(sha(current) == 'e9d08696d31a97f812bb7355725aef6a2be13f7a77a9835dd1798dbe4ef990ad',
            'Volume 10 complete producer inverse')
    return current


def before_lh20_export(current):
    """Accept only the complete reviewed V20 change, then replay older guards."""
    current = before_lh10_export(before_lh11_export(current))
    if sha(current) != 'e9d08696d31a97f812bb7355725aef6a2be13f7a77a9835dd1798dbe4ef990ad':
        return current
    for indent, label in ((4, b'plain export integration'), (8, b'plain section writer'),
                          (12, b'aggregate order'), (12, b'exact aggregate bytes')):
        start = b' ' * indent + b'# BEGIN Volume 20 ' + label + b'\n'
        end = b' ' * indent + b'# END Volume 20 ' + label + b'\n'
        require(current.count(start) == current.count(end) == 1, 'Volume 20 unique producer edit')
        a, b = current.index(start), current.index(end)
        require(a < b, 'Volume 20 producer edit order')
        current = current[:a] + current[b + len(end):]
    require(sha(current) == '0348ed2bee711937d899568a9a221d7aa2ba2a7261a95ea9f6cf544581531e43',
            'Volume 20 complete producer inverse')
    return current


def before_lh18_app_aliases(current):
    """Undo the reviewed app-alias exclusion in the whole producer (PR #136)."""
    current = before_lh20_export(current)
    if sha(current) != '0348ed2bee711937d899568a9a221d7aa2ba2a7261a95ea9f6cf544581531e43':
        return current
    edits = (
        (b'    lh18_app_aliases = set()\n', b''),
        (b'        lh18_bindings, lh18_app_aliases = lh18.preflight(',
         b'        lh18_bindings = lh18.preflight('),
        (b'        if rel in lh18_app_aliases:\n'
         b'            continue  # App JSON stays public; only the authenticated owner writes plain output.\n', b''),
    )
    for after, before in edits:
        require(current.count(after) == 1, 'Volume 18 app-alias unique producer edit')
        current = current.replace(after, before, 1)
    require(sha(current) == '64894dd226b390e15ce0564377cfb00366a91c7c71b96cd7447f09012618d04e',
            'Volume 18 app-alias complete producer inverse')
    return current


def before_lh18_export(current):
    """Undo only the authenticated four Volume 18 main-generator insertions."""
    current = before_lh18_app_aliases(current)
    if sha(current) != '64894dd226b390e15ce0564377cfb00366a91c7c71b96cd7447f09012618d04e':
        return current
    # Byte intervals of the new-only hunks, in exact successor coordinates.
    for start, length in reversed(((29204, 292), (29804, 360), (37660, 92), (42213, 123))):
        current = current[:start] + current[start + length:]
    require(sha(current) == '8a24dc86aaee2620bf5c919ac5bc45b8cde80d38bac4c6a7ce474bf872ad1882',
            'Volume 18 complete producer inverse')
    return current


def before_karduner_export(current):
    """Undo only the authenticated Karduner-only branch for historical QA."""
    current = before_lh18_export(before_karduner_volume11_export(current))
    if sha(current) != '8a24dc86aaee2620bf5c919ac5bc45b8cde80d38bac4c6a7ce474bf872ad1882':
        return current
    block = (
        b'        if book == "yisroel-karduner":\n'
        b'            rows = sorted(rows, key=lambda r: int(r["torah"]))\n'
        b'            if [r["url"] for r in rows] != [f"/reader-plain/{book}/1/{n}/" for n in range(1, 26)]:\n'
        b'                raise ValueError("Karduner full text must include the complete edition in print order")\n'
    )
    require(current.count(block) == 1, 'Karduner unique producer edit')
    restored = current.replace(block, b'')
    require(sha(restored) == '5e3b2d58661e029f09fde4bcf5cf4141d0d7c6672ea2ed1ae51c46efc7a00867',
            'Karduner complete producer inverse')
    return restored


def before_joy_reading_order(current):
    """Restore the whole producer before the reviewed reading-order changes."""
    current = before_karduner_export(current)
    if sha(current) != '5e3b2d58661e029f09fde4bcf5cf4141d0d7c6672ea2ed1ae51c46efc7a00867':
        return current
    edits = (
        (b'_segment_order = _load_sibling("reader_segment_order")\n', b''),
        (b'for i, seg in enumerate(_segment_order.in_reading_order(segs, data), 1):',
         b'for i, seg in enumerate(segs, 1):'),
    )
    for after, before in edits:
        require(current.count(after) == 1, 'Joy reading order unique producer edit')
        current = current.replace(after, before)
    require(sha(current) == PRODUCER_SHA256, 'Joy reading order complete producer inverse')
    return current


def exact(left, right):
    """Type- AND dictionary/list-order-sensitive source equality; no sorting."""
    return json.dumps(left, ensure_ascii=False) == json.dumps(right, ensure_ascii=False)


def authority():
    raw = BANK.read_bytes()
    require(sha(raw) == BANK_SHA256, 'navigation inverse authority bytes')
    bank = json.loads(raw)
    require(sha(before_joy_reading_order((ROOT / 'scripts/build-reader-plain-text.py').read_bytes())) == PRODUCER_SHA256,
            'navigation actual producer bytes')
    require(sha((ROOT / 'scripts/reader_export_repairs.py').read_bytes()) == HELPER_SHA256, 'navigation actual helper bytes')
    require(bank['producer']['afterSHA256'] == PRODUCER_SHA256 and bank['helperSHA256'] == HELPER_SHA256, 'navigation authority anchors')
    return bank


def inverse(current, declaration):
    require(len(current) == declaration['afterBytes'] and sha(current) == declaration['afterSHA256'], 'navigation complete after body')
    restored = current
    previous = len(current) + 1
    for edit in reversed(declaration['edits']):
        at = edit['afterOffset']
        new, old = edit['after'].encode(), edit['before'].encode()
        require(type(at) is int and 0 <= at < previous and at + len(new) <= previous, 'navigation inverse edit interval')
        require(restored[at:at + len(new)] == new, 'navigation inverse exact edit body')
        restored = restored[:at] + old + restored[at + len(new):]
        previous = at
    require(len(restored) == declaration['beforeBytes'] and sha(restored) == declaration['beforeSHA256'], 'navigation complete predecessor body')
    return restored


def before_karduner_volume11_export(current):
    """Undo the exact Volume 11 aggregate before applying earlier inverses."""
    if sha(current) == '7f31b2c276fc961623d6499a12b65d3fe39ae4a745839418d695a0a37cb8dcd9':
        # Undo only the scoped alias skip, shared claimant arguments and preflight move.
        lines = current.splitlines(keepends=True)
        del lines[622:624]
        lines[557:559] = [lines[557].removesuffix(b',\n') + b')\n']
        edition = lines[545:550]
        del lines[545:551]
        lines[566:566] = edition
        current = b''.join(lines)
        require(sha(current) == 'df876225d50d3c101eb4e7c31bb0dd712f1d734c0992a047b30f510060122fb5',
                'Volumes 12–13 app alias inverse')
    if sha(current) == 'df876225d50d3c101eb4e7c31bb0dd712f1d734c0992a047b30f510060122fb5':
        lines = current.splitlines(keepends=True)
        for start, length in [(761, 7), (619, 13), (588, 3), (566, 5)]:
            del lines[start:start + length]
        current = b''.join(lines)
        require(sha(current) == '3e4bd0994b574cfd5f2467f827c95321d609b4d8ad4b7375c94c8c7dcad20b1e', 'Volumes 12–13 complete producer inverse')
    # Later Volume 1 and 8–9 work changed the same producer, not the
    # Karduner block. Admit only the exact combined successor and recover
    # the entire pre-existing Volume 11 input before its normal checks.
    if sha(current) == '3e4bd0994b574cfd5f2467f827c95321d609b4d8ad4b7375c94c8c7dcad20b1e':
        for start_offset, end_offset, before in (
            (39681, 39778, b''),
            (31945, 32520, b''),
            (31721, 31743, b''),
            (31273, 31513, b''),
            (22681, 22809, b'        txt_lines.append(f"Segment {idx}")\n        md_lines.append(f"\\n## Segment {idx}\\n")\n'),
            (16418, 16587, b'    toc = "\\n".join(f\'<li><a href="#segment-{html.escape(str(s["index"]))}">Segment {html.escape(str(s["index"]))}</a></li>\' for s in segments)\n'),
            (16248, 16267, b'  <h2>Segment {idx}</h2>\n'),
            (15562, 15709, b'        idx = html.escape(str(seg["index"]))\n'),
            (14553, 14777, b''),
            (14306, 14365, b''),
        ):
            current = current[:start_offset] + before + current[end_offset:]
        require(sha(current) == 'c24a34810669c4a284c0211a6cc1c2e8dfd7decb29d07e83f02ffdbe2d15900f',
                'Volume 1 and 8–9 complete producer inverse')
    start = b'            # BEGIN Karduner Volume 11 aggregate\n'
    end = b'            # END Karduner Volume 11 aggregate\n'
    if start in current or end in current:
        # Preserve both independently admitted histories. The combined file
        # first reverses Karduner to the exact LH-only producer, then the
        # existing LH inverse recovers their common predecessor.
        predecessor = {
            '23544c0461ddc60748b01e7f1b979f17e0933d5a2ebb0d4ce67a7e7aa84a4b23': '6e6bc824fe58295b84140a93056b172c38727880429f2caeaec4893330eabb3f',
            'c24a34810669c4a284c0211a6cc1c2e8dfd7decb29d07e83f02ffdbe2d15900f': '710af46cc4117547edb27e258d33111481aa7961377ab0c4a57dc862b7d2e1c8',
        }.get(sha(current))
        require(predecessor is not None, 'Karduner Volume 11 complete producer successor')
        require(current.count(start) == current.count(end) == 1, 'Karduner Volume 11 unique producer edit')
        a, b = current.index(start), current.index(end) + len(end)
        require(sha(current[a:b]) == 'c1d712da9d71b63709cb6d7637f69de714ef6dbc79aa0ed1b7a00a8dfc2dfa69',
                'Karduner Volume 11 complete producer edit')
        current = current[:a] + (
            b'            rows = sorted(rows, key=lambda r: int(r["torah"]))\n'
            b'            if [r["url"] for r in rows] != [f"/reader-plain/{book}/1/{n}/" for n in range(1, 26)]:\n'
            b'                raise ValueError("Karduner full text must include the complete edition in print order")\n'
        ) + current[b:]
        require(sha(current) == predecessor,
                'Karduner Volume 11 complete producer inverse')
    return current


def historical_producer_bytes(current):
    """Whole literal current producer -> whole authentic 2e producer, not AST pruning."""
    return inverse(before_joy_reading_order(current), authority()['producer'])


def source_apparatus(label, value):
    """Independent explicit source-tree walk, no candidate block-generation oracle."""
    if isinstance(value, dict):
        result = []
        for key in value:
            result += source_apparatus(label + ' — ' + key, value[key])
        return result
    if isinstance(value, list):
        result = []
        for position, item in enumerate(value, 1):
            result += source_apparatus(label + ' ' + str(position), item)
        return result
    if value is None or value == '':
        return []
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    language = 'he' if any('\u0590' <= c <= '\u05ff' for c in str(value)) else 'en'
    return [[label, language, text]]


def authenticate_source_projection(source_bytes, actual, relative, declaration):
    require(len(source_bytes) == declaration['sourceBytes'] and sha(source_bytes) == declaration['sourceSHA256'], 'navigation complete genuine source')
    source = json.loads(source_bytes)
    raw = json.loads(actual['index.json'])
    require(raw.get('schema') == 'reader-plain-source-projection-v1', 'navigation projection schema')
    require(raw.get('sourceFile') == '/reader/' + relative, 'navigation physical source filename')
    require(exact([raw.get(k) for k in ('bookId', 'part', 'torah')], declaration['actualIdentity']), 'navigation physical output owner')
    require(raw.get('plainUrl') == declaration['actualPlainUrl'], 'navigation physical output URL')
    metadata = {k: v for k, v in source.items() if k != 'segments'}
    require(exact(raw.get('sourceMetadata'), metadata), 'navigation complete original metadata')
    originals, emitted = source['segments'], raw.get('segments')
    require(isinstance(emitted, list) and len(emitted) == len(originals), 'navigation original record cardinality')
    for position, (original, current) in enumerate(zip(originals, emitted, strict=True), 1):
        require(exact(current.get('sourceSegment'), original), 'navigation complete original record')
        he, en = original.get('he_nikud') or original.get('he') or '', original.get('en') or ''
        blocks = []
        for lang, text in [('he', he), ('en', en)]:
            if text:
                blocks.append(['Source text', lang, text])
        if original.get('he_nikud') and original.get('he') and original['he'] != original['he_nikud']:
            blocks.append(['Original Hebrew', 'he', original['he']])
        for field, value in original.items():
            if field not in ('index', 'he', 'he_nikud', 'en'):
                blocks.extend(source_apparatus(field, value))
        expected = {'index': original.get('index') or position, 'he': he, 'en': en,
                    'sourceIndex': original.get('index'), 'sourcePosition': position,
                    'sourceSegment': original, 'blocks': blocks}
        require(exact(current, expected), 'navigation literal projection/position/index/notes/references')
    document = []
    for field in DOCUMENT_FIELDS:
        if field in source:
            document.extend(source_apparatus(field, source[field]))
    require(exact(raw.get('documentBlocks'), document), 'navigation complete document apparatus')
    require(list(raw) == ['bookId', 'part', 'torah', 'title', 'hebrewTitle', 'sourceUrl', 'plainUrl', 'segments', 'schema', 'documentBlocks', 'sourceFile', 'sourceMetadata'], 'navigation complete projection field schema')


def historical_output_views(relative, source_bytes, actual):
    """All four actual complete outputs remain on disk unchanged.

    Nonselected historical controls pass through byte-identically. Six explicit
    selected source controls join reviewed CLI pins before exact inversion.
    """
    bank = authority()
    require(set(actual) == set(FORMATS), 'navigation complete actual format domain')
    if relative not in bank['controls']:
        return dict(actual)
    declaration = bank['controls'][relative]
    # Pin every complete body before inspecting fields or discarding anything.
    for name in FORMATS:
        pin = declaration['outputs'][name]
        require(len(actual[name]) == pin['afterBytes'] and sha(actual[name]) == pin['afterSHA256'], 'navigation actual complete output: ' + name)
    authenticate_source_projection(source_bytes, actual, relative, declaration)
    return {name: inverse(actual[name], declaration['outputs'][name]) for name in FORMATS}
