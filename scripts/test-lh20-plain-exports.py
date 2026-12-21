#!/usr/bin/env python3
"""Replay the real plain CLI against a byte-pinned V20 Reader source tree."""
import argparse
import importlib.util
import io
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile

import lh20_plain_exports as v20

ROOT = Path(__file__).resolve().parents[1]
BASE = '3e8989c2fe04352187fb5b8a68973db13be4c9eb'
PRODUCER = 'scripts/build-reader-plain-text.py'
EPUB_PIN = '1359b9a1d362a674bce76e825847ed490c4b0400f20d338d3fe98a12c74b8962'


def suite():
    spec = importlib.util.spec_from_file_location('lh18_plain_fixture', ROOT / 'scripts/test-lh18-plain-exports.py')
    assert spec and spec.loader
    helper = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(helper)
    return helper


def run(root, *argv, expect=None):
    result = subprocess.run(argv, cwd=root, text=True, capture_output=True, timeout=140)
    if expect is None:
        assert result.returncode == 0, (argv, result.stdout, result.stderr)
    else:
        assert result.returncode != 0 and expect in result.stderr, (argv, result.stdout, result.stderr)
    return result


def write_json(path, obj):
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_text(json.dumps(obj, ensure_ascii=False) + '\n', encoding='utf-8')


def replay(root, source_root, pin, edition_pin, epub_path):
    assert v20.sha(epub_path.read_bytes()) == EPUB_PIN
    projection_raw = (source_root / v20.PROJECTION).read_bytes()
    assert v20.sha(projection_raw) == pin
    edition = json.loads(projection_raw)
    assert edition["editionSHA256"] == edition_pin and edition["inputs"]["epub"]["sha256"] == EPUB_PIN
    routes = list(range(19, 35))
    assert set(edition["routes"]) == {str(n) for n in routes}
    for asset in edition["media"].values():
        rel = "public" + asset["url"]
        data = (source_root / rel).read_bytes()
        assert v20.sha(data) == asset["sha256"]
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        (root / rel).write_bytes(data)
    fixture = suite()
    producer, baseline = fixture.load()
    fixture.build_fixture(root, baseline)
    keep = ['index.json', *[f'halacha-{n}.json' for n in (2, 3, 18, *routes, 35, 100)]]
    full = ['public/reader/likutay-halachos/part-4/' + f for f in keep]
    with tarfile.open(fileobj=io.BytesIO(fixture.git('archive', BASE, *full))) as archive:
        for f in full:
            (root / f).write_bytes(archive.extractfile(f).read())
    scripts = root / 'scripts'
    scripts.mkdir()
    actual = (ROOT / PRODUCER).read_bytes()
    siblings = {m.decode() + '.py' for m in re.findall(rb'''_load_sibling\(["'](\w+)["']\)''', actual)}
    for name in siblings | {'reader-legacy-bookless-paths.json'}:
        shutil.copyfile(ROOT / 'scripts' / name, scripts / name)
    output = root / 'public/reader-plain'
    old_out = root / 'predecessor'
    build = (sys.executable, PRODUCER)
    (root / PRODUCER).write_bytes(fixture.git('show', f'{BASE}:{PRODUCER}'))
    previous = run(root, *build)
    assert json.loads(previous.stderr.split('Legacy plain navigation: ', 1)[1])['pages'] == 117
    output.rename(old_out)
    (root / PRODUCER).write_bytes(actual)
    (root / v20.PROJECTION).parent.mkdir(parents=True, exist_ok=True)
    (root / v20.PROJECTION).write_bytes(projection_raw)
    binder = (sys.executable, 'scripts/lh20_plain_exports.py', '--projection-sha256', pin, '--edition-sha256', edition_pin, '--routes')
    binding_result = run(root, *binder, *map(str, routes))
    (root / v20.BINDING).write_text(binding_result.stdout, encoding='utf-8')
    bound = json.loads(binding_result.stdout)
    good = run(root, *build)
    old_files, new_files = fixture.sha_tree(old_out), fixture.sha_tree(output)
    assert set(old_files) == set(new_files)
    changed = {name for name in old_files if old_files[name] != new_files[name]}
    wanted = {f'{v20.BOOK}/4/{n}/{name}' for n in routes for name in v20.FORMATS}
    assert changed == wanted | {'index.json', f'{v20.BOOK}/full.txt', f'{v20.BOOK}/full.md', f'{v20.BOOK}/index.html'}, changed - wanted
    old_catalog = json.loads((old_out / 'index.json').read_bytes())['entries']
    new_catalog = json.loads((output / 'index.json').read_bytes())['entries']
    assert [row['url'] for row in old_catalog] == [row['url'] for row in new_catalog]
    for n, route in edition['routes'].items():
        d = output / v20.BOOK / '4' / n
        old = old_out / v20.BOOK / '4' / n
        obj = json.loads((d / 'index.json').read_bytes())
        assert obj['segments'] == route['segments'] and 'legacyAnnotationContext' not in obj
        txt, md, page = [(d / f'index.{ext}').read_bytes().decode() for ext in ('txt', 'md', 'html')]
        for row in route['segments']:
            for lang, field, _ in v20.LANGUAGES:
                coord = row['sourceCoordinates'][lang]
                if coord is None:
                    continue
                literal = (coord.get('markerLiteral') or '') + row[field]
                assert (lang.upper() + ':\n' + literal + '\n') in txt
                assert f'<span>{v20.escape(literal)}</span>' in md
            for note in row['sourceFootnotes']:
                assert note['text'] in txt and v20.escape(note['text']) in page and note['callHref'] in page
        historical = re.findall(r'<section id="(segment-[^"]+)"', (old / 'index.html').read_text(encoding='utf-8'))
        assert historical == re.findall(r'<section id="(segment-[^"]+)"', page)
        expected = {name: new_files[f'{v20.BOOK}/4/{n}/{name}'] for name in v20.FORMATS}
        assert bound['sections'][n]['sectionSHA256'] == expected
        for ext in ('txt', 'md'):
            assert (output / v20.BOOK / f'full.{ext}').read_bytes().count((d / f'index.{ext}').read_bytes()) == 1
    part_order = re.findall(rb'href="/reader-plain/likutay-halachos/4/(\d+)/"', (output / v20.BOOK / 'index.html').read_bytes())
    assert [int(n) for n in part_order] == [1, 2, 3, 18, *routes, 35, 100]
    print(run(root, 'node', str(ROOT / 'scripts/test-lh20-plain-resolver.mjs'), str(root)).stdout.strip())
    # Generate actual build aliases, then isolate the selected copied cohort.
    alias = root / 'public/reader' / v20.DIRECTORY / 'torah-19.json'
    reader = root / 'public/reader'
    before_aliases = set(reader.rglob('torah-*.json'))
    shutil.copyfile(ROOT / 'scripts/create-app-aliases.cjs', scripts / 'create-app-aliases.cjs')
    run(root, 'node', 'scripts/create-app-aliases.cjs')
    selected_aliases = {reader / v20.DIRECTORY / f'torah-{n}.json' for n in routes}
    actual_aliases = set(reader.rglob('torah-*.json')) - before_aliases
    assert selected_aliases <= actual_aliases
    for path in actual_aliases - selected_aliases:
        path.unlink()
    for n in routes:
        assert (reader / v20.DIRECTORY / f'torah-{n}.json').read_bytes() == (reader / v20.source_path(n)).read_bytes()
    original_alias = alias.read_bytes()
    run(root, *build)
    assert fixture.sha_tree(output) == new_files and alias.read_bytes() == original_alias

    def unsafe(path, payload, message):
        before = path.read_bytes() if path.is_file() else None
        try:
            if payload is None:
                path.unlink()
            elif isinstance(payload, Path):
                if path.exists():
                    path.unlink()
                path.symlink_to(payload)
            else:
                path.write_bytes(payload)
            run(root, *build, expect=message)
            assert fixture.sha_tree(output) == new_files
        finally:
            if path.exists() or path.is_symlink():
                path.unlink()
            if before is not None:
                path.write_bytes(before)

    unsafe(root / v20.BINDING, None, 'missing or non-file input')
    unsafe(root / v20.PROJECTION, b'{}', 'byte pin mismatch')
    unsafe(alias, b'{}', 'unrecognized app alias')
    unsafe(alias, root / 'public/reader' / v20.source_path(19), 'symlink input')
    unsafe(alias.with_name('section-19.json'), original_alias, 'foreign output claimant')
    unsafe(alias.with_name('index.json'), b'{"book":"likutay-halachos","part":4,"torahs":[]}', 'index ownership/order')
    bad = {**bound, 'routes': [19]}
    unsafe(root / v20.BINDING, json.dumps(bad).encode(), 'projection edition or route membership')
    # Adjustment is explicit: an exact one-route projection binds; merely narrowing the existing binding does not.
    edition['routes'] = {'19': edition['routes']['19']}
    write_json(root / v20.PROJECTION, edition)
    narrow_pin = v20.sha((root / v20.PROJECTION).read_bytes())
    args = list(binder)
    args[args.index(pin)] = narrow_pin
    narrowed = json.loads(run(root, *args, '19').stdout)
    assert narrowed['routes'] == [19] and list(narrowed['sections']) == ['19']
    (root / v20.BINDING).write_text(binding_result.stdout, encoding='utf-8')
    (root / v20.PROJECTION).write_bytes(projection_raw)
    run(root, *build)
    assert fixture.sha_tree(output) == new_files
    print(good.stdout.strip())
    print(f'PASS: real Volume 20 projection grounded in the supplied Google EPUB; 16 current routes; {len(new_files)} outputs, 117 legacy navigation pages; 7 pre-reset refusals; resolver swap and exact narrower binder')
    return binding_result.stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--epub', type=Path, required=True)
    parser.add_argument('--source-root', type=Path, required=True)
    parser.add_argument('--projection-sha256', required=True)
    parser.add_argument('--edition-sha256', required=True)
    parser.add_argument('--binding-out', type=Path, help='Optionally retain the verified binding at a new absolute path')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='lh20-plain-') as folder:
        binding = replay(Path(folder), args.source_root, args.projection_sha256, args.edition_sha256, args.epub)
    if args.binding_out:
        assert args.binding_out.is_absolute()
        with args.binding_out.open('x', encoding='utf-8') as f:
            f.write(binding)


if __name__ == '__main__':
    main()