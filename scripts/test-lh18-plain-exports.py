#!/usr/bin/env python3
"""Replay the real plain producer on genuine, bounded Git operands (no site build)."""
import argparse
from collections import Counter
import contextlib
import hashlib
from html.parser import HTMLParser
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import types
from unittest.mock import patch
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
HERE = ROOT / 'scripts'
BASE = '8db60e0115f8ad6ea9bdbf1fc3fa36a9f0d05549'
PRODUCER = 'scripts/build-reader-plain-text.py'
BOOK = 'likutay-halachos'
CANDIDATE = 'src/data/lh18-reader.json'
NUMBERS = list(range(66, 81))
CONTROLS = (28, 29, 43, 57)
FORMATS = ('index.txt', 'index.md', 'index.html', 'index.json')
LANGUAGES = (('he', 'he_nikud'), ('en', 'en'))
PLAIN = f'/reader-plain/{BOOK}'
CROSSWALK_SHA = '873bdec55931eca8bd5a988339ebe50c20a2e60c2cd154a60b22aae63e0b3228'


def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args])


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def load():
    spec = importlib.util.spec_from_file_location('lh18_plain_producer', ROOT / PRODUCER)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    baseline = types.ModuleType('lh18_plain_baseline')
    baseline.__file__ = str(ROOT / PRODUCER)
    raw = git('show', f'{BASE}:{PRODUCER}')
    assert digest(raw) == '8a24dc86aaee2620bf5c919ac5bc45b8cde80d38bac4c6a7ce474bf872ad1882'
    exec(compile(raw, baseline.__file__, 'exec'), baseline.__dict__)
    return mod, baseline


def build_fixture(directory, baseline):
    raw = git('show', f'{BASE}:{CANDIDATE}')
    assert digest(raw) == '68f44714b4c76cfc6992a2a1fa266a6a671b77fc98c20a2356fbbfa8f19aa554'
    edition = json.loads(raw)
    files = {'public/reader/catalog.json', CANDIDATE, f'public/reader/{BOOK}/part-3/index.json',
             f'public/reader/{BOOK}/part-1/index.json'}
    for part, sections in ((1, CONTROLS), (3, (7, 9, *range(64, 82))), (4, (1,))):
        files.update(f'public/reader/{BOOK}/part-{part}/halacha-{n}.json' for n in sections)
    # Same genuine navigation witnesses as the existing ownership regression.
    for alias in baseline._navigation.load_legacy_paths():
        part, section = alias.split('/')[-2:]
        relative = (f'likutay-nanach/volume-{part}/chapter-251-{section}.json' if section.startswith('topic-')
                    else f'likutay-moharan/part-{part}/torah-{section}.json')
        files.add(f'public/reader/{relative}')
    for medium in edition['media'].values():
        if medium['role'] in ('study_aid_diagram', 'print_ornament_component', 'ornament'):
            files.add('public' + medium['url'])
    with tarfile.open(fileobj=io.BytesIO(git('archive', BASE, *sorted(files)))) as archive:
        members = {m.name for m in archive if m.isfile()}
        assert members == files
        for name in sorted(members):
            target = directory / name
            target.parent.mkdir(parents=True, exist_ok=True)
            stream = archive.extractfile(name)
            assert stream is not None
            target.write_bytes(stream.read())
    return edition


def run(producer, directory, out):
    stderr, stdout = io.StringIO(), io.StringIO()
    with (patch.object(producer, 'ROOT', directory), patch.object(producer, 'READER_DIR', directory / 'public/reader'),
          patch.object(producer, 'OUT_DIR', out), contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr)):
        producer.main()
    assert json.loads(stderr.getvalue().split('Legacy plain navigation: ', 1)[1])['pages'] == 117
    return stdout.getvalue().strip()


def run_cli(directory):
    scripts = directory / 'scripts'
    scripts.mkdir(exist_ok=True)
    actual = (ROOT / PRODUCER).read_bytes()
    siblings = set(re.findall(rb'''_load_sibling\(["'](\w+)["']\)''', actual))
    names = {name.decode() + '.py' for name in siblings} | {'reader-legacy-bookless-paths.json'}
    for name in sorted(names):
        shutil.copyfile(HERE / name, scripts / name)
    (directory / PRODUCER).write_bytes(actual)
    result = subprocess.run([sys.executable, PRODUCER], cwd=directory, check=True, timeout=120,
                            text=True, capture_output=True)
    assert json.loads(result.stderr.split('Legacy plain navigation: ', 1)[1])['pages'] == 117
    return result.stdout.strip()


def sha_tree(directory):
    return {p.relative_to(directory).as_posix(): digest(p.read_bytes()) for p in directory.rglob('*') if p.is_file()}


def verify_baseline(old, directory, out):
    print('OLD:', run(old, directory, out))
    row = json.loads((out / BOOK / '3/66/index.json').read_bytes())
    assert [x['index'] for x in row['segments']] == [1, 4]
    assert not row.get('sourcePublication')
    assert f'/reader-plain/{BOOK}/3/81/index.txt' in (out / BOOK / 'full.txt').read_text()
    guards = directory / f'public/reader/{BOOK}/part-3/halacha-66.json'
    payload = guards.read_bytes()
    guards.write_bytes(payload + b'\n')
    prior = out.with_name('old-negative')
    prior.mkdir()
    sentinel = prior / 'preexisting.txt'
    sentinel.write_bytes(b'previous output must survive rejected input\n')
    try:
        print('OLD altered preimage:', run(old, directory, prior))
        assert not sentinel.exists(), 'OLD unexpectedly preflighted the earlier preimage'
    finally:
        guards.write_bytes(payload)
    print('RED: OLD emitted earlier /66 as current, included /81 in full.txt, and reset prior output on altered preimage')


class Page(HTMLParser):
    def __init__(self, content):
        super().__init__()
        self.ids = []
        self.hrefs = []
        self.feed(content)
        self.close()

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if value := fields.get('id'):
            self.ids.append(value)
        if value := fields.get('href'):
            self.hrefs.append(value)


def source_text(node, calls):
    """Read the XML source slice independently; footnote calls aren't prose."""
    chunks = []
    position = 0

    def emit(text):
        nonlocal position
        if text:
            chunks.append(text)
            position += len(text)

    def traverse(elem):
        emit(elem.text)
        for child in elem:
            if child.tag == 'br':
                emit('\n')
            elif child.get('role') == 'doc-noteref':
                calls[child.attrib['id']] = position
            else:
                traverse(child)
            emit(child.tail)

    traverse(node)
    return ''.join(chunks)


def verify_crosswalk(crosswalk, directory, old, edition):
    raw = crosswalk.read_bytes()
    assert digest(raw) == CROSSWALK_SHA
    crosswalk_data = json.loads(raw)
    assert crosswalk_data['sourceEdition']['pin'] == edition['editionSHA256']
    roster = crosswalk_data['routeRoster']
    assert [row['n'] for row in roster] == [*NUMBERS, 81]
    for row in roster:
        n = row['n']
        assert digest((directory / row['baseFile']).read_bytes()) == row['baseFileSha256']
        for name in FORMATS:
            body = (old / BOOK / '3' / str(n) / name).read_bytes()
            evidence = row['plainOutput'][name]
            assert (len(body), digest(body)) == (evidence['bytes'], evidence['sha256']), (n, name)
        actual_page = Page((old / BOOK / '3' / str(n) / 'index.html').read_text())
        assert actual_page.ids == row['plainOutput']['fragmentIds']
        if n == 81:
            assert row['finalSection'] is None
            continue
        route = edition['routes'][str(n)]
        assert route['id'] == row['finalSection'] and route['url'] == row['route']
        numbered = [s for s in route['segments'] if s['sourceReference'] is not None]
        for section, evidence in zip(numbered, row['finalNumbered'], strict=True):
            assert section['sourceReference'] == evidence['n']
            for lang, key in LANGUAGES:
                fields = evidence[lang]
                coord = section['sourceCoordinates'][lang]
                for label in ('block', 'span', 'bodySpan', 'markerLiteral', 'sourceAnchor'):
                    assert coord[label] == fields[label]
                body = section[key]
                witness = fields['body']
                assert (len(body), len(body.encode()), digest(body.encode())) == (witness['cp'], witness['bytes'], witness['sha256'])
                markers = [a for a in section['sourceLinks'][lang] if a['kind'] == 'marker']
                assert [a['href'] for a in markers] == [fields['reciprocalHref']]
                call_ids = [nt['callHref'].rsplit('-call-', 1)[-1] for nt in section['sourceFootnotes'] if nt['language'] == lang]
                assert ['call-' + cid for cid in call_ids] == fields['noteCallIds']
        structural = [s for s in route['segments'] if s['sourceReference'] is None]
        expected = {tuple(v[lang]['block'] if v[lang] else None for lang, _ in LANGUAGES): v for v in row['finalStructure']}
        assert len(expected) == len(structural)
        for source in structural:
            pair = tuple(source['sourceCoordinates'][lang]['block'] if source['sourceCoordinates'][lang] else None
                         for lang, _ in LANGUAGES)
            view = expected.pop(pair)
            assert source['structuralCorrespondence'] == {k: view[k] for k in ('role', 'status', 'afterNumber', 'beforeNumber')}
            for lang, key in LANGUAGES:
                assert source[key] == (view[lang]['text'] if view[lang] else '')
        assert not expected
    print('Crosswalk: exact old 64 output hashes and old IDs; 15 current owners, bilingual coordinates, source labels and reciprocal calls')


def verify_sections(new, old, edition):
    marks, roles, legacy, notes, diagrams = [], Counter(), 0, 0, 0
    for n in NUMBERS:
        route = edition['routes'][str(n)]
        target = new / BOOK / '3' / str(n)
        txt, md, page, data = ((target / name).read_text() for name in FORMATS)
        exported = json.loads(data)
        assert exported['sourceUrl'] == route['url'] and exported['plainUrl'] == f'{PLAIN}/3/{n}/'
        assert 'legacyAnnotationContext' not in exported
        assert {k: exported[k] for k in route if k != 'legacyAnnotationContext'} == {k:v for k,v in route.items() if k != 'legacyAnnotationContext'}
        assert f'<link rel="canonical" href="https://ajew.org{route["url"]}">' in page
        doc = Page(page)
        assert len(doc.ids) == len(set(doc.ids))
        assert all(href[1:] in doc.ids for href in doc.hrefs if href.startswith('#'))
        assert all(href.startswith(('/', 'https://', '#')) for href in doc.hrefs)
        main, history = page.split('</main>', 1)
        old_folder = old / BOOK / '3' / str(n)
        old_rows = json.loads((old_folder / 'index.json').read_bytes())['segments']
        old_ids = [f'segment-{row["index"]}' for row in old_rows]
        assert [aid for aid in doc.ids if aid.startswith('segment-')] == old_ids
        assert not set(old_ids) & set(Page(main).ids)
        for row, anchor in zip(old_rows, old_ids, strict=True):
            result = re.search(rf'<section id="{anchor}"[^>]*>.*?</section>', history, re.S)
            assert result is not None
            node = ET.fromstring(result[0])
            assert {item.attrib['lang']: item.text for item in node.findall('div')} == {k: row[k] for k in ('he','en') if row[k]}
            link = node.find('p/a')
            assert link is not None and link.get('href') == route['url'] + '#seg-' + str(row['index'])
        legacy += len(old_ids)
        last = -1
        for row in route['segments']:
            anchor, role = row['canonicalAnchor'], row['sourceRole']
            roles[role] += 1
            if row['sourceReference'] is not None:
                marks.append(row['sourceReference'])
            start = main.index(f'id="{anchor}"')
            assert start > last
            last = start
            assert 'seg-' + row['index'] in doc.ids
            assert f'data-source-role="{role}"' in main[start:start + len(anchor) + len(role) + 64]
            for lang, key in LANGUAGES:
                markup = route['views'][anchor][lang]
                coord = row['sourceCoordinates'][lang]
                if coord is None:
                    assert markup is None and not row[key]
                    continue
                assert main.count(markup) == 1
                node = ET.fromstring(markup)
                literal = coord.get('markerLiteral', '') + row[key]
                calls = {}
                assert source_text(node, calls) == literal
                assert literal in txt and literal in md
                for nt in [n for n in row['sourceFootnotes'] if n['language'] == lang]:
                    notes += 1
                    call_id = nt['callHref'].split('#', 1)[1]
                    matches = [a for a in node.iter('a') if a.get('id') == call_id]
                    assert len(matches) == 1 and matches[0].attrib['href'] == nt['href']
                    assert nt['href'] in doc.hrefs and nt['callHref'] in doc.hrefs
                    assert nt['text'] in txt and nt['href'] in md and nt['callHref'] in md
                    span = coord.get('span', {'cp': [0], 'utf8': [0]})
                    cp = nt['callOffset'] - span['cp'][0]
                    assert calls.pop(call_id) == cp
                    assert len(literal[:cp].encode()) == nt['callOffsetUtf8'] - span['utf8'][0]
                assert not calls
        editorial = main.split('<aside class="editorial"', 1)[1]
        for block in route['aid']['blocks']:
            assert editorial.count(block['html']) == 1
            if block['text']:
                assert block['text'] in txt and block['text'] in md
        for diagram in route['aid']['diagrams']:
            diagrams += 1
            assert diagram['asset']['url'] in txt and diagram['asset']['url'] in md
            assert diagram['alt'] in txt
        if n == 69:
            assert route['printSignoff']['asset']['url'] in txt and route['printSignoff']['asset']['url'] in md
            assert '<aside class="signoff">' in editorial
        if n == 73:
            supplement = edition['supplements']['chanuka-supplement']['url']
            assert supplement in txt and supplement in md and supplement in doc.hrefs
            assert exported['relatedMaterial'][0]['relation'] == 'separate_supplement'
        if n in (66, 80):
            for row in old_rows:
                witness = row['en']
                if len(witness) > 100:
                    assert witness not in txt and witness not in md and witness not in main and witness not in data
    assert marks == [*range(1, 161), *range(182, 338)]
    assert roles == {'matched_source_paragraph': 316, 'unit_heading': 15, 'item_marker': 112, 'embedded_subheading': 15}
    assert (notes, diagrams, legacy) == (556, 30, edition['counts']['legacy_contexts'])
    print(f'Sections: {sum(roles.values())} typed rows, {notes} note calls, {diagrams} diagrams, {legacy} distinct earlier HTML anchors')


def verify_aggregate(new, old):
    changed_sections = {f'{BOOK}/3/{n}/{name}' for n in NUMBERS for name in FORMATS}
    changed_meta = {'index.html', 'index.json', f'{BOOK}/index.html', f'{BOOK}/full.txt', f'{BOOK}/full.md'}
    original, actual = sha_tree(old), sha_tree(new)
    assert actual.keys() == original.keys()
    assert {p for p in actual if actual[p] != original[p]} == changed_sections | changed_meta
    print(f'Byte equality: {len(actual) - len(changed_sections) - len(changed_meta)} unaffected complete artifacts, including all four /81 and /64–65 files and both sitemaps')
    catalog = json.loads((new / 'index.json').read_bytes())
    old_catalog = json.loads((old / 'index.json').read_bytes())
    assert catalog['total'] == old_catalog['total'] == len(catalog['entries'])
    current_urls = [f'{PLAIN}/3/{n}/' for n in NUMBERS]
    assert [row['url'] for row in catalog['entries']] == [row['url'] for row in old_catalog['entries']]
    rows = {row['url']: row for row in catalog['entries']}
    for row in old_catalog['entries']:
        if row['url'] not in current_urls:
            assert rows[row['url']] == row
    for n in NUMBERS:
        url = f'{PLAIN}/3/{n}/'
        assert rows[url]['editionProjectionSHA256'] == digest((ROOT / CANDIDATE).read_bytes())
        assert rows[url]['sectionSHA256'] == {name: actual[f'{BOOK}/3/{n}/{name}'] for name in FORMATS}
    book = new / BOOK
    expected = [f'{PLAIN}/1/{n}/' for n in (28, 57, 29, 43)]
    expected += [f'{PLAIN}/3/{n}/' for n in (64, 65, 7, 9)] + current_urls + [f'{PLAIN}/4/1/']
    book_page = (book / 'index.html').read_text()
    before_aside, historical = book_page.split('<aside>', 1)
    assert re.findall(r'<li><a href="([^"]+)"', before_aside) == expected
    assert Page(historical).hrefs == [f'{PLAIN}/3/81/']
    txt = [f'{BOOK} — complete plain text', f'Source index: https://ajew.org/reader/{BOOK}/', '', 'Sections:']
    md = [f'# {BOOK} — complete plain text', f'\nSource index: https://ajew.org/reader/{BOOK}/\n', '## Sections']
    for url in expected:
        title = rows[url]['title']
        txt.append(f'- {title} — https://ajew.org{url}index.txt')
        md.append(f'- [{title}]({url}) — [TXT]({url}index.txt)')
    txt.append('\n\n====================\n')
    md.append('\n---\n')
    for url in expected:
        address = new / url.removeprefix('/reader-plain/').strip('/')
        title = rows[url]['title']
        txt.extend([f'\n\n# {title}', f'URL: https://ajew.org{url}\n', (address / 'index.txt').read_text()])
        md.extend([f'\n\n# {title}', f'\nURL: https://ajew.org{url}\n', (address / 'index.md').read_text()])
    assert (book / 'full.txt').read_text() == '\n'.join(txt).strip() + '\n'
    assert (book / 'full.md').read_text() == '\n'.join(md).strip() + '\n'
    print(f'Full-book concordance: {len(expected)} complete fixture sections in exact order; /81 standalone and absent from book bodies')


def verify_refusals(actual, directory, out):
    before = sha_tree(out)
    reader = directory / 'public/reader'
    part = reader / BOOK / 'part-3'
    candidate = directory / CANDIDATE
    file66, file81 = part / 'halacha-66.json', part / 'halacha-81.json'
    index = part / 'index.json'
    image = directory / 'public/images/lh-study/volume-18/en-image1.png'
    moved = directory / 'preserved-input'

    def refused(label, diagnostic):
        mutated_input = sha_tree(directory / 'public')
        try:
            run(actual, directory, out)
        except ValueError as error:
            assert str(error).startswith('Volume 18 export: ') and diagnostic in str(error), (label, error)
        else:
            raise AssertionError(f'{label} did not refuse')
        assert sha_tree(out) == before and sha_tree(directory / 'public') == mutated_input
        print(f'Preserved prior foreign output: {label}')

    def alter(path, data, diagnostic):
        original = path.read_bytes()
        path.write_bytes(data)
        try:
            refused(path.name, diagnostic)
            assert path.read_bytes() == data
        finally:
            path.write_bytes(original)

    alter(candidate, candidate.read_bytes() + b'\n', 'byte pin mismatch')
    alter(file66, file66.read_bytes() + b'\n', 'byte pin mismatch')
    alter(file66, b'{', 'byte pin mismatch')
    alter(file81, (part / 'halacha-80.json').read_bytes(), 'byte pin mismatch')
    data = json.loads(index.read_bytes())
    data['torahs'].append(data['torahs'][-2])
    alter(index, json.dumps(data).encode(), 'Part 3 index ownership/order')
    alter(image, image.read_bytes() + b'bad', 'byte pin mismatch')
    adjacent = part / 'halacha-65.json'
    data = json.loads(adjacent.read_bytes())
    data['sourcePublication'] = {'schema': 'lh-authenticated-publication-v1', 'volume': 18}
    alter(adjacent, json.dumps(data).encode(), 'unauthorized Part 3 publication')
    for path in (candidate, file66, file81, index, image, part):
        path.rename(moved)
        kept = sha_tree(moved) if moved.is_dir() else digest(moved.read_bytes())
        try:
            if path != part:  # An entirely absent Part 3 is an unselected bounded input.
                refused('missing ' + path.name, 'missing or non-file input')
            path.symlink_to(moved)
            refused('linked ' + path.name, 'symlink input')
            assert path.is_symlink() and path.resolve() == moved
            assert (sha_tree(moved) if moved.is_dir() else digest(moved.read_bytes())) == kept
        finally:
            if path.is_symlink():
                path.unlink()
            moved.rename(path)
    foreign = reader / 'foreign-claimant.json'
    for part_value in (3, '3/../3'):
        data = json.loads(file66.read_bytes())
        data['part'] = part_value
        foreign.write_text(json.dumps(data))
        try:
            refused(f'foreign claimant with part {part_value}', 'foreign output claimant')
        finally:
            foreign.unlink()
    generated = part / 'torah-66.json'
    try:
        generated.write_bytes(file66.read_bytes() + b'\n')
        refused('app alias with unrecognized bytes', 'unrecognized app alias')
        generated.write_bytes(file81.read_bytes())
        refused('app alias with another section’s exact bytes', 'unrecognized app alias')
        generated.unlink()
        generated.symlink_to(file66)
        refused('symlinked app alias with matching bytes', 'symlink input')
    finally:
        generated.unlink(missing_ok=True)
    prior_writer = actual._lh_publication
    assert digest((HERE / 'lh_publication_exports.py').read_bytes()) == 'defe32bbaf26fffd3ef839dc6e1bca9dab6da32d37341f3a937f024c3e671bda'
    try:
        prior_writer.write_publication(out, {'sourcePublication': {'schema': 'lh-authenticated-publication-v1'}}, BOOK, '3', '82', '/unused')
    except AssertionError:
        pass
    else:
        raise AssertionError('Original Part 1 writer admitted arbitrary Part 3')
    assert sha_tree(out) == before
    print('Original Part 1 writer still rejects arbitrary Part 3 without writing')


def verify_app_aliases(directory, out, served_aliases):
    part = directory / 'public/reader' / BOOK / 'part-3'
    numbers = [*NUMBERS, 81]
    aliases = [part / f'torah-{n}.json' for n in numbers]
    baseline = sha_tree(out)
    scripts = directory / 'scripts'
    shutil.copyfile(HERE / 'create-app-aliases.cjs', scripts / 'create-app-aliases.cjs')
    reader = directory / 'public/reader'
    before_creation = set(reader.rglob('torah-*.json'))
    subprocess.run(['node', str(scripts / 'create-app-aliases.cjs')], cwd=directory,
                   check=True, timeout=30, capture_output=True)
    created = set(reader.rglob('torah-*.json')) - before_creation
    assert set(aliases) <= created
    assert all(p.read_bytes() == (part / f'halacha-{n}.json').read_bytes()
               for n, p in zip(numbers, aliases))
    # Keep the test restricted to the reserved ownership domain.
    for path in created - set(aliases):
        path.unlink()

    def replay(label):
        before = {p: digest(p.read_bytes()) for p in aliases}
        run_cli(directory)
        assert sha_tree(out) == baseline
        assert {p: digest(p.read_bytes()) for p in aliases} == before
        print(f'Identical four-format exports and whole books with {len(aliases)} {label} app aliases')
    try:
        replay('freshly generated')
        if served_aliases is not None:
            assert {p.name for p in served_aliases.glob('torah-*.json')} == {p.name for p in aliases}
            for alias in aliases:
                src = served_aliases / alias.name
                assert src.is_file() and not src.is_symlink()
                alias.write_bytes(src.read_bytes())
            replay('actual predecessor release')
    finally:
        for path in aliases:
            path.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline-only', action='store_true')
    parser.add_argument('--crosswalk', type=Path, help='exact private crosswalk.json (optional additional independent witness)')
    parser.add_argument('--served-aliases', type=Path, help='optional exact app JSONs from the preceding live release')
    args = parser.parse_args()
    actual, old = load()
    with tempfile.TemporaryDirectory(prefix='lh18-export-', dir=os.environ.get('TMPDIR')) as temp:
        directory = Path(temp)
        edition = build_fixture(directory, old)
        original, candidate = directory / 'old', directory / 'public/reader-plain'
        inputs = sha_tree(directory / 'public')
        verify_baseline(old, directory, original)
        if args.crosswalk:
            verify_crosswalk(args.crosswalk, directory, original, edition)
        if not args.baseline_only:
            print('NEW CLI:', run_cli(directory))
            verify_sections(candidate, original, edition)
            verify_aggregate(candidate, original)
            verify_app_aliases(directory, candidate, args.served_aliases)
            verify_refusals(actual, directory, original)
            after = sha_tree(directory / 'public')
            assert {p: d for p, d in after.items() if not p.startswith('reader-plain/')} == inputs
            print('PASS: actual bounded producer, four section formats, whole-book assembly and fail-before-reset controls')


if __name__ == '__main__':
    main()
