#!/usr/bin/env python3
"""Exercise real V20 search writers and audit against a pinned Reader projection."""
import argparse
import copy
import gzip
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import subprocess
import sys
import tempfile

from lh20_search import BINDING, PROJECTION, load_documents, source_path

REPO = Path(__file__).resolve().parents[1]
BASE = '3e8989c2fe'
BUILD = ('build-light-search-index.py', 'build-reader-search-shards.py')
AUDIT = ('audit-reader-search-coverage.py', '--output', 'coverage.json')
CONTROL = '/reader/likutay-halachos/4/18'
NIKUD = re.compile(r'[\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7]')
CONTROL_POSTINGS = runpy.run_path(str(REPO / 'scripts/test-lh18-search.py'))['control_postings']


def read(path):
    return json.loads(path.read_bytes())


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False) + '\n', encoding='utf-8')


def git_bytes(path):
    return subprocess.check_output(['git', 'show', f'{BASE}:{path}'], cwd=REPO, timeout=15)


def run(root, *argv, fail=None):
    proc = subprocess.run([sys.executable, 'scripts/' + argv[0], *argv[1:]], cwd=root,
                          capture_output=True, text=True, timeout=90,
                          env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1'})
    if fail:
        assert proc.returncode and fail in proc.stderr, (argv, proc.returncode, proc.stderr)
    else:
        assert not proc.returncode, (argv, proc.returncode, proc.stderr)
    return proc.stdout


EXPECTED = dict(zip(map(str, range(19, 35)), (
    'YD1-H020', 'YD1-H021', 'YD1-H022', 'YD1-H024', 'YD1-H024-products', 'YD1-H025',
    'YD1-H027', 'YD1-H028', 'YD1-H029', 'YD1-H030', 'YD1-H031', 'YD1-H032', 'YD1-H033',
    'YD1-H034', 'YD1-H035', 'YD1-H036'), strict=True), **{'animal-signs-2': 'YD1-H023'})
ADDITIONAL = '/reader/likutay-halachos/volume-20/animal-signs-2'


def light_file(root, lang):
    suffix = f'-{lang}' if lang else ''
    return root / 'public/data' / f'light-search-index{suffix}.json.gz'


def light(root, lang):
    return json.loads(gzip.decompress(light_file(root, lang).read_bytes()))


def check(root, before, docs):
    paths = [doc['p'] for doc in read(root / 'public/reader-search/meta.json')['items']]
    assert [p for p in paths if p != ADDITIONAL] == [doc['p'] for doc in read(before / 'public/reader-search/meta.json')['items']]
    assert set(paths) == set(docs) | {CONTROL} and len(paths) == len(set(paths))
    control_id = paths.index(CONTROL)
    after_dir, old_dir = [p / 'public/reader-search' for p in (root, before)]
    assert (after_dir / f'docs/{control_id}.json').read_bytes() == (old_dir / f'docs/{control_id}.json').read_bytes()
    assert dict(CONTROL_POSTINGS(after_dir, {control_id})) == dict(CONTROL_POSTINGS(old_dir, {control_id}))
    light_by_lang = {lang: {x['l']: x for x in light(root, lang)} for lang in ('he', 'en', '')}
    for lang, catalog in light_by_lang.items():
        assert catalog[CONTROL] == next(x for x in light(before, lang) if x['l'] == CONTROL)
    edition = read(root / PROJECTION)
    count = 0
    for route, doc in docs.items():
        corpus = read(after_dir / f'docs/{paths.index(route)}.json')
        number = route.split('/')[-1]
        volume = (edition['routes'] | edition['additionalTeaching'])[number]
        teaching = [row for row in volume['segments'] if row['sourceRole'] != 'source_signoff']
        for places, row in zip(corpus['m'], teaching, strict=True):
            assert places[:2] == [row['index'], row['sourceReference']]
            for lang, start in [('he', 2), ('en', 4)]:
                body = row['en'] if lang == 'en' else NIKUD.sub('', row.get('he_nikud') or row['he'])
                selected = corpus[lang].encode('utf-16-le')[places[start]*2:places[start+1]*2].decode('utf-16-le')
                assert selected == ' '.join(body.split())
                assert corpus[lang] == light_by_lang[lang][route]['x']
            count += 1
        assert corpus['m'] == doc.locations == light_by_lang[''][route]['m']
        assert light_by_lang[''][route]['x'] == corpus['he'] + '\n\n' + corpus['en']
    report = read(root / 'coverage.json')
    assert report['summary']['fullReaderSearchPass']
    assert all(report['canonicalSourceByRoute'][route] == str(PROJECTION) for route in docs)
    print(f'{len(docs)} routes, {count} exact bilingual UTF-16 rows, unchanged control doc and four posting families')


def negatives(root, before, docs):
    meta = root / 'public/reader-search/meta.json'
    saved_meta = meta.read_bytes()
    en = light_file(root, 'en')
    saved_en, rows = en.read_bytes(), light(root, 'en')
    route = next(iter(docs))
    i = next(n for n, row in enumerate(rows) if row['l'] == route)
    document = root / 'public/reader-search/docs' / f"{next(i for i, item in enumerate(read(meta)['items']) if item['p'] == route)}.json"
    mutations = []
    for field, value in [('m', []), ('l', route + '/'), ('v20', 'bad')]:
        change = copy.deepcopy(rows)
        change[i][field] = value
        mutations.append((change, 'requires every scoped route' if field == 'l' else 'stale en light document'))
    mutations.extend([(rows[:i] + rows[i+1:], 'requires every scoped route'),
                      (rows + [rows[i]], 'requires every scoped route'),
                      ([row for row in rows if row['l'] != ADDITIONAL], 'requires every scoped route'),
                      (light(before, 'en'), 'requires every scoped route')])
    for change, error in mutations:
        try:
            en.write_bytes(gzip.compress(json.dumps(change, ensure_ascii=False).encode()))
            run(root, BUILD[1], fail=error)
            assert meta.read_bytes() == saved_meta
        finally:
            en.write_bytes(saved_en)
    old_light = light_file(root, 'he').read_bytes()
    for path, err in [(root / PROJECTION, 'source pin mismatch'), (docs[route].source_path, 'source pin mismatch'),
                      (root / BINDING, 'search binding missing')]:
        saved = path.read_bytes()
        try:
            path.write_bytes(b'{}' if path.name == BINDING.name else saved + b' ')
            run(root, BUILD[0], fail=err)
            assert light_file(root, 'he').read_bytes() == old_light
        finally:
            path.write_bytes(saved)
    old_doc = document.read_bytes()
    try:
        payload = read(document)
        payload['id'] = -1
        write(document, payload)
        run(root, *AUDIT, fail='stale shard document')
    finally:
        document.write_bytes(old_doc)
    try:
        changed = read(meta)
        standalone = next(item for item in changed['items'] if item['p'] == ADDITIONAL)
        standalone['p'] = CONTROL + '/legacy'
        write(meta, changed)
        run(root, *AUDIT, fail='foreign or stale shard metadata')
    finally:
        meta.write_bytes(saved_meta)
    print(f'{len(mutations) + 5} targeted refusals; accepted output survived; fresh audit follows')


def test_fixture(q, args):
    root, before = q / 'current', q / 'predecessor'
    for dest in (root, before):
        (dest / 'scripts').mkdir(parents=True)
        for p in (REPO / 'scripts').glob('*.py'):
            shutil.copyfile(p, dest / 'scripts' / p.name)
    (root / PROJECTION).parent.mkdir(parents=True)
    shutil.copyfile(args.source_root / PROJECTION, root / PROJECTION)
    for number in EXPECTED:
        if number.isdigit():
            rel = source_path(Path('.'), number)
            (root / rel).parent.mkdir(exist_ok=True, parents=True)
            (root / rel).write_bytes(git_bytes(rel))
    if args.projection_sha256:
        pins = ['--projection-sha256', args.projection_sha256, '--edition-sha256', args.edition_sha256,
                '--references', '100-547']
        route_args = [arg for key, unit in EXPECTED.items() for arg in ('--route', f'{key}={unit}')]
        swapped = ['22=YD1-H024-products' if arg == '22=YD1-H024' else '23=YD1-H024'
                   if arg == '23=YD1-H024-products' else arg for arg in route_args]
        run(root, 'lh20_search.py', *pins, *swapped, fail='catalogue differs from bound route identities')
        text = run(root, 'lh20_search.py', *pins, *route_args)
        (root / BINDING).write_text(text, encoding='utf-8')
    else:
        shutil.copyfile(args.source_root / BINDING, root / BINDING)
    assert {r.rsplit('/', 1)[-1]: v['unit'] for r, v in read(root / BINDING)['routes'].items()} == EXPECTED
    docs = load_documents(root)
    assert docs and CONTROL not in docs
    control = source_path(root, 18)
    control.parent.mkdir(exist_ok=True, parents=True)
    control.write_bytes(git_bytes(control.relative_to(root)))
    shutil.copytree(root / 'public/reader', before / 'public/reader')
    for dest in (before, root):
        for script in BUILD:
            run(dest, script)
    run(root, *AUDIT)
    check(root, before, docs)
    negatives(root, before, docs)
    run(root, BUILD[1])
    run(root, *AUDIT)
    check(root, before, docs)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-root', type=Path, required=True)
    parser.add_argument('--projection-sha256', help='Omit both pins to replay an approved binding')
    parser.add_argument('--edition-sha256')
    parser.add_argument('--fixture', type=Path, help='Keep outputs in this empty directory for the browser proof')
    args = parser.parse_args()
    if bool(args.projection_sha256) != bool(args.edition_sha256):
        parser.error('provide both pins, or neither')
    if args.fixture:
        args.fixture.mkdir(exist_ok=True)
        if any(args.fixture.iterdir()):
            parser.error('--fixture requires an empty directory')
        test_fixture(args.fixture, args)
    else:
        with tempfile.TemporaryDirectory(prefix='lh20-search-') as tmp:
            test_fixture(Path(tmp), args)