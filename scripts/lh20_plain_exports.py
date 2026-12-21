"""Edition-scoped Volume 20 plain exports. Bind from reviewed inputs, not a generated catalog."""
import argparse
from hashlib import sha256
from html import escape
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re

BOOK = 'likutay-halachos'
PART = '4'
DIRECTORY = Path(BOOK) / f'part-{PART}'
HUMAN = f'/reader/{BOOK}/{PART}'
PLAIN = f'/reader-plain/{BOOK}/{PART}'
VOLUME = f'/reader/{BOOK}/volume-20'
ORIGIN = 'https://ajew.org'
PROJECTION = Path('src/data/lh20-reader.json')
BINDING = Path('src/data/lh20-plain-exports.json')
CREDIT = 'Volume 20 edition. Source notes and any editorial material are separate from the teaching.'
FORMATS = ('index.txt', 'index.md', 'index.html', 'index.json')
LANGUAGES = (('he', 'he_nikud', 'rtl'), ('en', 'en', 'ltr'))


def require(ok, reason):
    if not ok:
        raise ValueError(f'Volume 20 export: {reason}')


def sha(raw):
    return sha256(raw).hexdigest()


def is_pin(value):
    return isinstance(value, str) and re.fullmatch('[a-f0-9]{64}', value) is not None


def regular(path):
    require(not any(p.is_symlink() for p in (*path.parents, path)), f'symlink input {path}')
    require(path.is_file(), f'missing or non-file input {path}')
    return path.read_bytes()


def object_json(raw):
    def unique(pairs):
        obj = dict(pairs)
        require(len(obj) == len(pairs), 'duplicate JSON key')
        return obj
    return json.loads(raw, object_pairs_hook=unique)


def pinned(path, digest):
    raw = regular(path)
    require(is_pin(digest) and sha(raw) == digest, f'byte pin mismatch: {path}')
    return raw


def source_path(n):
    return DIRECTORY / f'halacha-{n}.json'


def preflight(root, producer):
    """Return prepared files and app aliases; admit all inputs before reset."""
    path = root / BINDING
    projection = root / PROJECTION
    if not any(p.exists() or p.is_symlink() for p in (path, projection)):
        return {}, set()
    binding = object_json(regular(path))
    require(binding['schema'] == 'lh20-plain-binding-v1', 'binding schema')
    files, aliases = prepare(root, producer, binding)
    actual = {row['torah']: _section_contract(row) for _, row in files.values()}
    require(actual == binding['sections'], 'rendered section manifest mismatch')
    return files, aliases


def _section_contract(row):
    return {k: row[k] for k in ('sourceUrl', 'url', 'segments', 'sectionSHA256')}


def prepare(root, producer, binding):
    reader = producer.READER_DIR
    scope = binding['routes']
    require(isinstance(scope, list) and scope and all(type(n) is int and n > 0 for n in scope)
            and sorted(set(scope)) == scope, 'invalid route scope')
    numbers = [str(n) for n in scope]
    edition = object_json(pinned(root / PROJECTION, binding['projectionSHA256']))
    require(edition['schema'] == binding['projectionSchema'] and is_pin(binding['editionSHA256'])
            and edition['editionSHA256'] == binding['editionSHA256']
            and set(edition['routes']) == set(numbers), 'projection edition or route membership')
    index = object_json(regular(reader / DIRECTORY / 'index.json'))
    rows = [row for row in index['torahs'] if str(row['number']) in numbers]
    require(index['book'] == BOOK and type(index['part']) is int and str(index['part']) == PART
            and [row['number'] for row in rows] == scope
            and all(type(row['number']) is int for row in rows), 'Part 4 index ownership/order')
    prior_aliases = binding['priorAliasSHA256']
    require(isinstance(prior_aliases, dict) and set(prior_aliases) <= set(numbers)
            and all(is_pin(x) for x in prior_aliases.values()), 'invalid predecessor alias pins')
    media = {m['url']: m for m in edition.get('media', {}).values()}
    files, aliases, required_media = {}, set(), set()
    for row, n in zip(rows, numbers):
        route = edition['routes'][n]
        rel = source_path(n)
        path = reader / rel
        old = object_json(pinned(path, route['legacySHA256']))
        source = f'{HUMAN}/{n}'
        pub = route['sourcePublication']
        require(producer.infer_ids(path, old) == (BOOK, PART, n) and old['id'] == f'lh-{PART}-{n}'
                and row['hebrewTitle'] == old['hebrewTitle'] and row['url'] == source
                and route['url'] == source and route['owner'] == old['id']
                and pub['volume'] == 20 and pub['edition'] == edition['edition']
                and pub.get('editionSHA256', edition['editionSHA256']) == edition['editionSHA256'], f'physical/index/edition owner {n}')
        earlier = producer.collect_segments(old)
        context = route['legacyAnnotationContext']
        require(earlier and len({str(s['index']) for s in earlier}) == len(earlier), f'invalid historical plain projection {n}')
        # Native context stores the index on its envelope and supplies an empty
        # string for missing panes. Keep the unmodified old file as the plain oracle.
        native_context = [(s['index'], {field: s.get(field) or '' for field in ('he', 'he_nikud', 'en')})
                          for s in old['segments']]
        require([(c['index'], c['originalContext']) for c in context] == native_context
                and {str(s['index']) for s in earlier} <= {str(c['index']) for c in context}, f'earlier context mismatch {n}')
        alias = DIRECTORY / f'torah-{n}.json'
        alias_path = reader / alias
        if alias_path.exists() or alias_path.is_symlink():
            require(sha(regular(alias_path)) in (route['legacySHA256'], prior_aliases.get(n)), f'unrecognized app alias {alias}')
            aliases.add(alias)
        bodies, entry = render_section(n, route, earlier, binding['projectionSHA256'], required_media)
        body = producer._navigation.root_absolute_hrefs(bodies['index.html'].decode('utf-8'), entry['url'])
        bodies['index.html'] = body.encode('utf-8')
        entry['sectionSHA256'] = {name: sha(value) for name, value in bodies.items()}
        files[rel] = (bodies, entry)
    reserved = {f'{BOOK}/{PART}/{n}' for n in numbers}
    for path in reader.rglob('*.json'):
        rel = path.relative_to(reader)
        if rel in files or rel in aliases or rel.parts[0] in producer.SKIP_DIRS or path.name in ('catalog.json', 'index.json'):
            continue
        try:
            data = json.loads(path.read_bytes())
        except (OSError, ValueError):
            continue
        if isinstance(data, dict) and isinstance(data.get('segments'), list):
            identity = producer.infer_ids(path, data)
            require(os.path.normpath(os.path.join(*identity)) not in reserved, f'foreign output claimant {rel}')
    for url in sorted(required_media):
        require(isinstance(url, str) and url.startswith('/') and not url.startswith('//')
                and all(re.fullmatch(r'[A-Za-z0-9_.-]+', p) and p not in ('.', '..') for p in url[1:].split('/'))
                and url in media, f'foreign or undeclared media {url}')
        pinned(root / 'public' / url[1:], media[url]['sha256'])
    return files, aliases


def render_section(n, route, earlier, projection_sha, media):
    native, plain = route['url'], f'{PLAIN}/{n}/'
    title, hebrew = route['title'], route['hebrewTitle']
    rows, views = route['segments'], route.get('views', {})
    layout = route.get('layout') or {}
    require(isinstance(rows, list) and rows, f'empty teaching {n}')
    require(len({str(r['index']) for r in rows}) == len(rows), f'duplicate record index {n}')
    raw = {**{k: v for k, v in route.items() if k != 'legacyAnnotationContext'},
           'schema': 'lh20-layered-plain-v1', 'bookId': BOOK, 'part': PART, 'torah': n,
           'plainUrl': plain, 'sourceUrl': native, 'editionProjectionSHA256': projection_sha,
           'volumeContentsUrl': VOLUME, 'sourceQualification': CREDIT}
    txt = [title, hebrew, 'Source: ' + ORIGIN + native, CREDIT, 'Volume contents: ' + ORIGIN + VOLUME, '']
    md = ['# ' + ' '.join(title.splitlines()), hebrew, f'[Human Reader]({native})', CREDIT, f'[Volume contents]({VOLUME})', '']
    toc, teaching, editorial, history = [], [], [], []

    def literal_html(text, lang, direction):
        # A wrapper prevents HTML parsing from discarding the first literal LF.
        return f'<pre lang="{lang}" dir="{direction}"><span>{escape(text)}</span></pre>'

    def rich(markup):
        media.update(image['src'] for image in images(markup))
        return markup

    def images(markup):
        # Reader views contain HTML void elements, not necessarily XHTML.
        class Images(HTMLParser):
            def handle_starttag(self, tag, attrs):
                if tag == 'img':
                    found.append(dict(attrs))
        found = []
        Images().feed(markup)
        return found

    def block_html(block):
        return rich(block['html'])

    def layer(heading, blocks, anchor=None, links=()):
        if not blocks and not links:
            return
        id_attr = f' id="{escape(anchor)}"' if anchor else ''
        editorial.append(f'<aside class="editorial"{id_attr}><h2>{heading}</h2>')
        txt.extend([heading, ''])
        md.extend(['## ' + heading, ''])
        for block in blocks:
            editorial.append(block_html(block))
            if block.get('text'):
                txt.extend([block['text'], ''])
                md.extend([literal_html(block['text'], 'und', 'auto'), ''])
            for img in images(block['html']):
                url = img['src']
                label = img.get('alt') or 'Source image'
                txt.extend([label, ORIGIN + url, ''])
                md.extend([f'<a href="{escape(url)}">{escape(label)}</a>', ''])
        for label, url in links:
            txt.extend([label, ORIGIN + url, ''])
            md.extend([f'<a href="{escape(url)}">{escape(label)}</a>', ''])
            editorial.append(f'<p><a href="{escape(url)}">{escape(label)}</a></p>')
        editorial.append('</aside>')

    # Members can be separate source units on one Reader route.
    for member in (route.get('members') or {}).values():
        teaching.append(f'<span id="{escape(member["anchor"])}"></span>')
    for row in rows:
        anchor, role, index = row['canonicalAnchor'], row['sourceRole'], str(row['index'])
        ref = row['sourceReference']
        label = f'[{ref}]' if ref is not None else {
            'unit_heading': 'Teaching heading', 'item_marker': 'Item marker',
            'embedded_subheading': 'Source subheading or rubric', 'source_rubric': 'Source rubric',
            'source_signoff': 'Source signoff — separate from teaching',
        }.get(role, 'Source text')
        ea, el = escape(anchor), escape(label)
        toc.append(f'<li><a href="#{ea}">{el}</a></li>')
        txt.extend([label, 'Source row: ' + ORIGIN + native + '#' + anchor])
        md.extend([f'### {label}', f'[Source row]({native}#{anchor})', ''])
        alias = '' if anchor == f'seg-{index}' else f'<span id="seg-{escape(index)}"></span>'
        teaching.append(f'<section id="{ea}" data-source-role="{escape(role)}">{alias}<h2>{el}</h2>')
        for lang, field, direction in LANGUAGES:
            coord = row['sourceCoordinates'][lang]
            if coord is None:
                require(not row[field], f'unowned {lang} text at {n}/{index}')
                continue
            literal = (coord.get('markerLiteral') or '') + row[field]
            txt.extend([lang.upper() + ':', literal, ''])
            md.extend([literal_html(literal, lang, direction), ''])
            before = layout.get('before', {}).get(index, {}).get(lang, [])
            markup = views.get(anchor, {}).get(lang)
            teaching.append(f'<div class="side" lang="{lang}" dir="{direction}">'
                            + ''.join(map(block_html, before))
                            + (rich(markup) if markup else literal_html(literal, lang, direction)) + '</div>')
        notes = row['sourceFootnotes']
        if notes:
            heading = 'Source notes — separate from teaching'
            txt.extend([heading, ''])
            md.extend(['#### ' + heading, ''])
            teaching.append(f'<aside class="notes"><h3>{heading}</h3>')
            for note in notes:
                lang, text = note['language'], note['text']
                label = f'{lang.upper()} note {note["number"]}'
                href, call = note['href'], note['callHref']
                txt.extend([label, text, 'Definition: ' + ORIGIN + href, 'Call: ' + ORIGIN + call, ''])
                links = f'<a href="{escape(href)}">{escape(label)}</a> · <a href="{escape(call)}">Source call</a>'
                content = literal_html(text, lang, 'auto')
                md.extend([links, '', content, ''])
                teaching.append(f'<section><h4>{links}</h4>{content}</section>')
            teaching.append('</aside>')
        teaching.append('</section>')
    for blocks in layout.get('after', {}).values():
        teaching.extend(map(block_html, blocks))
    aid = route.get('aid') or {}
    layer('Editorial summary and study aids — separate from teaching', aid.get('blocks', []), aid.get('anchor'))
    signoff = route.get('printSignoff')
    print_links = []
    if signoff:
        url = signoff['asset']['url']
        media.add(url)
        print_links.append(('Print signoff: ' + ' '.join(signoff['lines']), url))
    layer('Publication signoff — separate from teaching', route.get('signoff') or [], links=print_links)
    for row in earlier:
        idx = escape(str(row['index']))
        history.append(f'<section id="segment-{idx}" class="earlier"><h3>Earlier segment {idx}</h3>'
                       f'<p><a href="{native}#seg-{idx}">Earlier context in Human Reader</a></p>')
        history.extend(f'<div lang="{lang}" dir="{direction}">{escape(row[lang])}</div>'
                       for lang, _, direction in LANGUAGES if row[lang])
        history.append('</section>')
    page = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)} — Plain Text</title><link rel="canonical" href="{ORIGIN}{native}">
<link rel="alternate" type="text/plain" href="{plain}index.txt"><link rel="alternate" type="text/markdown" href="{plain}index.md"><link rel="alternate" type="application/json" href="{plain}index.json">
<style>body{{font:1.05rem/1.65 system-ui,sans-serif;max-width:66rem;padding:1rem;margin:auto}}section,.editorial{{border-top:1px solid #777;padding:1rem 0}}.side,pre,.earlier div{{white-space:pre-wrap;overflow-wrap:anywhere}}pre{{font:inherit}}[lang=he]{{font-size:1.2rem}}img{{max-width:100%;height:auto}}</style></head><body>
<header><h1>{escape(title)}</h1><p lang="he" dir="rtl">{escape(hebrew)}</p><p>{CREDIT}</p><nav><a href="{native}">Human Reader</a> · <a href="{VOLUME}">Volume contents</a> · <a href="{plain}index.txt">TXT</a> · <a href="{plain}index.md">Markdown</a> · <a href="{plain}index.json">JSON</a> · <a href="#earlier-reader-context">Earlier plain URLs</a></nav></header>
<nav aria-label="Source contents"><ol>{''.join(toc)}</ol></nav><main>{''.join(teaching)}{''.join(editorial)}</main>
<aside id="earlier-reader-context" data-nosnippet><h2>Earlier plain fragments — historical context, not Volume 20</h2><p>These links retain their earlier text. No alignment to the corrected teaching is asserted.</p>{''.join(history)}</aside></body></html>
'''
    # Duplicate source IDs can silently turn a stable fragment into the wrong row.
    class Ids(HTMLParser):
        def handle_starttag(self, tag, attrs):
            for key, value in attrs:
                if key == 'id':
                    require(value and value not in ids, f'duplicate or empty HTML fragment {n}/{value}')
                    ids.add(value)
    ids = set()
    Ids().feed(page)
    bodies = dict(zip(FORMATS, ('\n'.join(txt) + '\n', '\n'.join(md) + '\n', page,
                               json.dumps(raw, ensure_ascii=False, indent=2) + '\n')))
    entry = dict(bookId=BOOK, part=PART, torah=n, title=' '.join(title.split()), hebrewTitle=' '.join(hebrew.split()),
                 url=plain, sourceUrl=native, segments=len(rows), editionProjectionSHA256=projection_sha,
                 editionVolume=20)
    return {name: value.encode('utf-8') for name, value in bodies.items()}, entry


def write_section(out_dir, prepared):
    files, entry = prepared
    out = out_dir / BOOK / PART / entry['torah']
    out.mkdir(parents=True, exist_ok=True)
    for name, body in files.items():
        (out / name).write_bytes(body)
    return entry


def aggregate(rows):
    """Apply numeric source order to the affected Part 4 only."""
    slots = [i for i, row in enumerate(rows) if row['part'] == PART and re.fullmatch(r'[1-9][0-9]*', row['torah'])]
    ordered = sorted((rows[i] for i in slots), key=lambda row: int(row['torah']))
    result = list(rows)
    for i, row in zip(slots, ordered):
        result[i] = row
    return result


def make_binding(root, producer, routes, projection_sha, edition_sha, projection_schema, prior_aliases=None):
    """Create the reviewed source and output contract; does not touch generated outputs."""
    binding = dict(schema='lh20-plain-binding-v1', routes=routes, projectionSHA256=projection_sha,
                   editionSHA256=edition_sha, projectionSchema=projection_schema,
                   priorAliasSHA256=prior_aliases if prior_aliases is not None else {})
    files, _ = prepare(root, producer, binding)
    binding['sections'] = {row['torah']: _section_contract(row) for _, row in files.values()}
    return binding


def main():
    import importlib.util
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--routes', type=int, nargs='+', required=True, help='Exact ordered Part 4 owners')
    parser.add_argument('--projection-sha256', required=True, help='Independently reviewed projection digest')
    parser.add_argument('--edition-sha256', required=True, help='Independently reviewed source edition digest')
    parser.add_argument('--projection-schema', default='lh20-reader-projection-v1')
    parser.add_argument('--prior-alias-pins', type=Path, help='Optional JSON mapping route number to immutable older app copy digest')
    args = parser.parse_args()
    path = Path(__file__).with_name('build-reader-plain-text.py')
    spec = importlib.util.spec_from_file_location('lh20_binding_producer', path)
    assert spec is not None and spec.loader is not None
    producer = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(producer)
    prior = object_json(regular(args.prior_alias_pins)) if args.prior_alias_pins else None
    binding = make_binding(producer.ROOT, producer, args.routes, args.projection_sha256, args.edition_sha256,
                           args.projection_schema, prior)
    print(json.dumps(binding, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
