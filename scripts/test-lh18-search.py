#!/usr/bin/env python3
"""Bounded integration gate: genuine light/shard builders, old and current.

Use --fixture EMPTY_DIRECTORY to retain the generated assets for browser QA.
No outputs are written to the checkout.
"""
import argparse
import copy
import gzip
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

from lh18_search import PROJECTION, PROJECTION_SHA256, ROUTES, teaching_segments

REPO = Path(__file__).resolve().parents[1]
BASE = '8db60e0115f8ad6ea9bdbf1fc3fa36a9f0d05549'
BUILDERS = ('build-light-search-index.py', 'build-reader-search-shards.py')
BOOK = 'public/reader/likutay-halachos/part-3'
NEIGHBORS = ('/reader/likutay-halachos/3/65', '/reader/likutay-moharan/1/1')
NIKUD = re.compile(r'[\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7]')


def read(path):
    return json.loads(path.read_bytes())


def git_bytes(rel):
    return subprocess.check_output(['git', 'show', f'{BASE}:{rel}'], cwd=REPO, timeout=12)


def populate(root, predecessor=False):
    (root / 'scripts').mkdir(parents=True)
    # Shard/audit root is based on the resolved caller path. Use byte copies,
    # not symlinks to the checkout, for every executable/helper.
    for p in (REPO / 'scripts').glob('*.py'):
        if predecessor and p.name in BUILDERS:
            (root / 'scripts' / p.name).write_bytes(git_bytes(f'scripts/{p.name}'))
        else:
            shutil.copyfile(p, root / 'scripts' / p.name)
    for rel in [*(f'{BOOK}/halacha-{n}.json' for n in range(65, 82)),
                'public/reader/likutay-moharan/part-1/torah-1.json',
                'src/data/chanuka-halachos.json', str(PROJECTION)]:
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(git_bytes(rel))


def run(root, name, *args, fails=None):
    proc = subprocess.run([sys.executable, f'scripts/{name}', *args], cwd=root,
                          env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1'},
                          capture_output=True, text=True, timeout=25)
    if fails:
        assert proc.returncode != 0 and fails in proc.stderr, (name, proc.returncode, proc.stdout, proc.stderr)
    else:
        assert proc.returncode == 0, (name, proc.returncode, proc.stdout, proc.stderr)
        print(f'{root.name}: {name}: {proc.stdout.splitlines()[0]}')


def light_file(root, kind=''):
    return root / 'public' / 'data' / f'light-search-index{kind}.json.gz'


def gzip_read(path):
    with gzip.open(path, 'rt', encoding='utf-8') as handle:
        return json.load(handle)


def light(root, kind):
    return {d['l']: d for d in gzip_read(light_file(root, kind))}


def normalized_text(value):
    return ' '.join(value.split())


def exact_slice(text, start, end):
    return text.encode('utf-16-le')[start * 2:end * 2].decode('utf-16-le')


def control_postings(root, controls):
    # Shared bucket bytes necessarily change for new Volume 18 terms; project
    # onto the fixed control IDs to compare their exact posting memberships.
    for kind in ('shards', 'words', 'phrases', 'letters'):
        for file in sorted((root / kind).rglob('*')):
            if not file.is_file() or file.name == 'meta.json':
                continue
            if file.suffix == '.json':
                entries = {term: [i for i in ids if i in controls] for term, ids in read(file).items()}
                hits = {term: ids for term, ids in entries.items() if ids}
            elif kind == 'phrases':
                hits = [(term, i) for term, i in struct.iter_unpack('<II', file.read_bytes()) if i in controls]
            else:
                hits = [i for (i,) in struct.iter_unpack('<I', file.read_bytes()) if i in controls]
            if hits:
                yield str(file.relative_to(root)), hits


def check(root, before):
    shards = root / 'public/reader-search'
    old_shards = before / 'public/reader-search'
    meta, old_meta = [read(p / 'meta.json') for p in (shards, old_shards)]
    paths = [item['p'] for item in meta['items']]
    assert paths == [item['p'] for item in old_meta['items']]
    assert meta['total'] == len(paths) == len(set(paths)) == 18
    assert set(paths) == set(ROUTES).union(NEIGHBORS)
    cohort = {kind: light(root, kind) for kind in ('-he', '-en', '')}
    for kind, current in cohort.items():
        prior = light(before, kind)
        assert list(current) == list(prior) == paths
        for link in NEIGHBORS:
            # Preserve serialization, not just dict equality.
            assert json.dumps(current[link], ensure_ascii=False) == json.dumps(prior[link], ensure_ascii=False)
    for link in NEIGHBORS:
        item_id = paths.index(link)
        assert meta['items'][item_id] == old_meta['items'][item_id]
        name = f'docs/{item_id}.json'
        assert (shards / name).read_bytes() == (old_shards / name).read_bytes()
    control_ids = {paths.index(p) for p in NEIGHBORS}
    assert dict(control_postings(shards, control_ids)) == dict(control_postings(old_shards, control_ids))

    projection = read(root / PROJECTION)
    refs, locations, ids = [], 0, set()
    for route, number in ROUTES.items():
        item_id = paths.index(route)
        entry = meta['items'][item_id]
        doc = read(shards / f'docs/{item_id}.json')
        old_doc = read(old_shards / f'docs/{item_id}.json')
        source = read(root / BOOK / f'halacha-{number}.json')
        assert entry['v18'] == doc['v18'] == PROJECTION_SHA256
        assert all(doc[key] == value for key, value in entry.items())
        assert doc['id'] == item_id
        hd, ed, joined = [cohort[k][route] for k in ('-he', '-en', '')]
        assert (doc['he'], doc['en']) == (hd['x'], ed['x'])
        assert hd['v18'] == ed['v18'] == joined['v18'] == PROJECTION_SHA256
        assert doc['m'] == hd['m'] == ed['m'] == joined['m']
        assert joined['x'] == doc['he'] + '\n\n' + doc['en']
        selected = projection['routes'].get(str(number))
        if number == 81:
            records = source['segments']
            assert doc['t'] == 'Purim VI — Earlier Reader text'
            assert doc['h'] == 'פורים ו — נוסח קודם של הקורא'
            assert [x[0] for x in doc['m']] == [x[0] for x in old_doc['m']] == [3, 4, 6]
            assert (doc['he'], doc['en']) == (old_doc['he'], old_doc['en'])
        else:
            assert selected is not None
            assert doc['t'] == normalized_text(selected['title'])
            assert doc['h'] == normalized_text(selected['hebrewTitle'])
            assert hd['a'] == source['hebrewTitle']
            assert normalized_text(source['hebrewTitle']) in hd['a']
            assert doc['en'] != old_doc['en']
            records = selected['segments']
            refs.extend(r['sourceReference'] for r in records if r['sourceReference'] is not None)
            for old in source['segments']:
                assert f"seg-{old['index']}" not in {f'seg-{r[0]}' for r in doc['m']}
        assert len(doc['m']) == len(records)
        he, en = [], []
        for row, record in zip(doc['m'], records):
            idx, ref, he_start, he_end, en_start, en_end = row
            assert (idx, ref) == (record['index'], record.get('sourceReference', record['index']))
            if selected is not None:
                assert idx not in ids
                ids.add(idx)
                assert selected['views'][record['sourceOwner']]['he'] is not None
                assert selected['views'][record['sourceOwner']]['en'] is not None
            he.append(normalized_text(NIKUD.sub('', record.get('he_nikud') or record['he'])))
            en.append(normalized_text(record['en']))
            assert exact_slice(doc['he'], he_start, he_end) == he[-1]
            assert exact_slice(doc['en'], en_start, en_end) == en[-1]
            locations += 1
        assert doc['he'] == ' '.join(he) and doc['en'] == ' '.join(en)
    assert refs == [*range(1, 161), *range(182, 338)]
    print(f'{locations} bilingual locations; {len(refs)} numbered teaching rows; {len(NEIGHBORS)} byte-fixed control documents')


def check_refusals(root, before):
    out = root / 'public/reader-search/meta.json'
    saved_meta = out.read_bytes()
    en = light_file(root, '-en')
    good = en.read_bytes()
    original = gzip_read(en)
    refusals = 0
    try:
        shutil.copyfile(light_file(before, '-en'), en)
        run(root, BUILDERS[1], fails='Stale Volume 18 en light document')
        refusals += 1
        assert out.read_bytes() == saved_meta
        target = next(i for i, d in enumerate(original) if d['l'].endswith('/3/66'))
        mutants = []
        missing = copy.deepcopy(original)
        missing.pop(target)
        mutants.append((missing, 'requires every scoped route exactly once'))
        duplicate = copy.deepcopy(original)
        duplicate.append(duplicate[target])
        mutants.append((duplicate, 'requires every scoped route exactly once'))
        no_pin = copy.deepcopy(original)
        del no_pin[target]['v18']
        mutants.append((no_pin, 'Stale Volume 18 en light document'))
        collision = copy.deepcopy(original)
        collision[target]['m'][1][0] = collision[target]['m'][0][0]
        mutants.append((collision, 'Stale Volume 18 en light document'))
        for operand, message in mutants:
            with gzip.open(en, 'wt', encoding='utf-8') as f:
                json.dump(operand, f, ensure_ascii=False)
            run(root, BUILDERS[1], fails=message)
            refusals += 1
            assert out.read_bytes() == saved_meta
    finally:
        en.write_bytes(good)

    he = light_file(root, '-he')
    saved_he = he.read_bytes()
    try:
        with gzip.open(he, 'wt', encoding='utf-8') as f:
            json.dump([d for d in gzip_read(light_file(before, '-he')) if d['l'] not in ROUTES], f)
        run(root, BUILDERS[1], fails='Volume 18 he light catalog requires every scoped route exactly once')
        refusals += 1
        assert out.read_bytes() == saved_meta
    finally:
        he.write_bytes(saved_he)

    prior = root / BOOK / 'halacha-66.json'
    proj = root / PROJECTION
    good_light = light_file(root, '-he').read_bytes()
    for victim, message in ((prior, 'route inventory'), (proj, str(PROJECTION))):
        parked = victim.with_suffix('.fixture-parked')
        victim.rename(parked)
        try:
            run(root, BUILDERS[0], fails=message)
            refusals += 1
            assert light_file(root, '-he').read_bytes() == good_light
        finally:
            parked.rename(victim)
    good_input = prior.read_bytes()
    try:
        prior.write_bytes(good_input + b' ')
        run(root, BUILDERS[0], fails='source pin mismatch')
        run(root, BUILDERS[1], fails='source pin mismatch')
        refusals += 2
        assert out.read_bytes() == saved_meta
    finally:
        prior.write_bytes(good_input)
    projection = read(proj)
    # Exercise semantic invariants behind the byte seal without changing it.
    for fault, message in (('lineage', 'Missing Volume 18 publication lineage'),
                           ('collision', 'Colliding Volume 18 search anchor')):
        volume = copy.deepcopy(projection['routes']['66'])
        publication = volume['sourcePublication']
        if fault == 'lineage':
            publication['editionSHA256'] = 'invalid'
        else:
            volume['segments'].append(volume['segments'][0])
            publication['units'][0]['recordIndices'].append(volume['segments'][0]['index'])
        try:
            teaching_segments(volume, read(prior), projection, set())
        except ValueError as error:
            assert message in str(error), error
            refusals += 1
        else:
            raise AssertionError(f'admitted {fault}')
    print(f'{refusals} stale/incomplete/collision refusals; previously accepted outputs survived')


def main_fixture(directory):
    root, before = directory / 'current', directory / 'predecessor'
    populate(root)
    populate(before, predecessor=True)
    for site in (before, root):
        for name in BUILDERS:
            run(site, name)
    run(root, 'audit-reader-search-coverage.py', '--output', 'coverage.json')
    report = read(root / 'coverage.json')
    assert report['summary']['fullReaderSearchPass']
    assert report['canonicalSourceByRoute']['/reader/likutay-halachos/3/66'] == str(PROJECTION)
    assert report['canonicalSourceByRoute']['/reader/likutay-halachos/3/81'] == f'{BOOK}/halacha-81.json'
    check(root, before)
    check_refusals(root, before)
    run(root, BUILDERS[1])
    check(root, before)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fixture', type=Path)
    args = parser.parse_args()
    if args.fixture:
        path = args.fixture.resolve()
        path.mkdir(exist_ok=True)
        if any(path.iterdir()):
            parser.error('--fixture requires an empty directory')
        main_fixture(path)
    else:
        with tempfile.TemporaryDirectory(prefix='lh18-search-') as tmp:
            main_fixture(Path(tmp))
