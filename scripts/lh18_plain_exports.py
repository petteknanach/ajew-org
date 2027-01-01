"""Bound Volume 18 export adapter; never a general Part 3 publication fallback."""
from hashlib import sha256
from html import escape
import json
import os
from pathlib import Path
from typing import Any
import xml.etree.ElementTree as ET

BOOK = 'likutay-halachos'
PART = '3'
PART_DIR = Path(BOOK) / 'part-3'
NUMBERS = tuple(str(n) for n in range(66, 81))
HISTORICAL = '81'
HUMAN = f'/reader/{BOOK}/{PART}'
PLAIN = f'/reader-plain/{BOOK}/{PART}'
VOLUME = f'/reader/{BOOK}/volume-18'
ORIGIN = 'https://ajew.org'
PROJECTION = 'src/data/lh18-reader.json'
PROJECTION_SHA = '68f44714b4c76cfc6992a2a1fa266a6a671b77fc98c20a2356fbbfa8f19aa554'
EDITION_SHA = '7509a25f56ab0450fc3f71e5d5f37dfac2d9cc2729b1d01e28f28a08dc206d32'
HISTORICAL_SHA = '607c4a903b0ddde35067cf17dd9126bac133c79ac5d134eb02f862a1cdc107f2'
# Exact older app copies already served before Volume 18. These are never
# plain-text owners. Fresh copies must match the authenticated source instead.
LEGACY_APP_ALIAS_SHA = {
    '66': '77692d76fa1f56f3f2d1f092d53949c818b66875f682e34ed7e880d80c248b78',
    '67': 'f71a02f5ed2f267878a433719b37bcf622cb931cb707ec3a089ef81e3e1413f8',
    '68': 'c35e903901bae6d4d2909a8345c002937f117caf36cb7dcd843e185aaf4b834b',
    '69': '66035a666ae91d616d56dcab6a63185fb10fa6cdcfc7f783facf184ca614f773',
    '70': 'c0be079f732a571adc7fcd26166d2971d64b0ca8bf6c8f11b8ab60eee4b23597',
    '71': '90ca89abb757b8999e51e63dd54956754f408a4a01015d244636aaf01ff5c6a6',
    '73': 'ce6033443a0d0f9938aa26934c26db83980cf66d22f11d89ee592ece954a28ce',
    '75': 'd16f37a5dff85f90d2618d6b9893311b2658f8ed884be9b5cfa644af52384ad2',
    '77': '7b1cc626a4335df1b49a550dc5c22e849a6262bb963f1f3da57e5b4544cb1e2b',
    '78': 'ec2b69ef9571a9c09ffc6b273fca877fadb873f0b7ce6c38abca933e075c8701',
    '79': '790ed751e3df179e58c08115ba38bbf6a5a420afdbb2722ae7431655ee12fda1',
    '80': 'ce7267eb4e288d53a57fb40e18aa0bee7b16b8f4f0056d6b5744d102d2026e4e',
}
CREDIT = 'Matched Volume 18 edition. Source notes, study aids and publication signoff are separate from the teaching. Supplementary works are not part of this teaching.'
ROLES = {'unit_heading': 'Teaching heading', 'item_marker': 'Item marker',
         'embedded_subheading': 'Source subheading or rubric'}
LANGUAGES = (('he', 'he_nikud', 'rtl'), ('en', 'en', 'ltr'))


def require(ok, reason):
    if not ok:
        raise ValueError(f'Volume 18 export: {reason}')


def regular(path):
    for member in (*reversed(path.parents), path):
        require(not member.is_symlink(), f'symlink input {member}')
    require(path.is_file(), f'missing or non-file input {path}')
    return path.read_bytes()


def pinned(path, digest):
    raw = regular(path)
    require(sha256(raw).hexdigest() == digest, f'byte pin mismatch: {path}')
    return raw


def source_path(number):
    return PART_DIR / f'halacha-{number}.json'


def preflight(root, reader, infer_ids, collect_segments, skip_dirs, lh1213_bindings=(), lh1213_aliases=()):
    """Bind all 15 current owners and the distinct historical owner before reset."""
    edition = json.loads(pinned(root / PROJECTION, PROJECTION_SHA))
    require(edition['schema'] == 'lh18-reader-composition-v1' and edition['editionSHA256'] == EDITION_SHA
            and tuple(edition['routes']) == NUMBERS, 'projection edition or route membership')
    index = json.loads(regular(reader / PART_DIR / 'index.json'))
    number_set = {*NUMBERS, HISTORICAL}
    require(isinstance(index, dict) and isinstance(index.get('torahs'), list)
            and all(isinstance(row, dict) and 'number' in row for row in index['torahs']), 'Part 3 index structure')
    directory_rows = [row for row in index['torahs'] if str(row['number']) in number_set]
    require(index['book'] == BOOK and index['part'] == 3
            and [row['number'] for row in directory_rows] == [int(n) for n in (*NUMBERS, HISTORICAL)],
            'Part 3 index ownership/order')
    routes = edition['routes']
    old_segments = {}
    protected = {source_path(n) for n in number_set}
    app_aliases = set()
    for row in directory_rows:
        n = str(row['number'])
        path = reader / source_path(n)
        route = routes.get(n)
        source_sha = route['legacySHA256'] if route is not None else HISTORICAL_SHA
        old = json.loads(pinned(path, source_sha))
        require(infer_ids(path, old) == (BOOK, PART, n) and old['id'] == f'lh-3-{n}'
                and row['url'] == f'{HUMAN}/{n}' and row['hebrewTitle'] == old['hebrewTitle'], f'physical/index owner {n}')
        alias = PART_DIR / f'torah-{n}.json'
        alias_path = reader / alias
        if alias_path.exists() or alias_path.is_symlink():
            alias_raw = regular(alias_path)
            require(sha256(alias_raw).hexdigest() in (source_sha, LEGACY_APP_ALIAS_SHA.get(n)),
                    f'unrecognized app alias {alias}')
            app_aliases.add(alias)
        old_segments[n] = collect_segments(old)
        require(old_segments[n], f'empty earlier output {n}')
        if route is not None:
            role = 'likutay_halachos_special_reading' if n == '74' else 'likutay_halachos'
            require(route['role'] == role and route['owner'] == old['id'] and route['url'] == row['url']
                    and route['sourcePublication']['edition'] == edition['edition']
                    and route['sourcePublication']['volume'] == 18, f'edition owner {n}')
            require([c['originalContext'] for c in route['legacyAnnotationContext']] == old['segments']
                    and {s['index'] for s in old_segments[n]} <= {c['index'] for c in route['legacyAnnotationContext']},
                    f'earlier context verse or fragment mismatch {n}')

    # The main producer accepts metadata identities from outside a physical work.
    # Refuse a second claimant (including a normalized destination) before reset.
    reserved = {f'{BOOK}/{PART}/{n}' for n in number_set}
    # Share the existing full claimant scan with the other qualified Part 3 owners.
    reserved.update(f'{BOOK}/{PART}/{path.stem.removeprefix("halacha-")}' for path in lh1213_bindings)
    protected.update(lh1213_bindings)
    protected.update(lh1213_aliases)
    for path in reader.rglob('*.json'):
        rel = path.relative_to(reader)
        if rel in protected or rel in app_aliases or rel.parts[0] in skip_dirs or path.name in ('catalog.json', 'index.json'):
            continue
        try:
            data = json.loads(path.read_bytes())
        except (OSError, ValueError):
            continue  # No decoded input could claim an ordinary destination.
        if isinstance(data, dict) and isinstance(data.get('segments'), list):
            identity = infer_ids(path, data)
            owner = os.path.normpath(os.path.join(*identity))
            require(owner not in reserved, f'foreign output claimant {rel}: {owner}')
            require(not (identity[:2] == (BOOK, PART) and 'sourcePublication' in data),
                    f'unauthorized Part 3 publication {rel}')

    media = {asset['url']: asset for asset in edition['media'].values()}
    verified = set()
    files = {}
    for n, route in routes.items():
        for block in route['aid']['blocks'] + route['signoff']:
            for img in ET.fromstring(block['html']).iter('img'):
                verified.add(img.attrib['src'])
        if route['printSignoff']:
            verified.add(route['printSignoff']['asset']['url'])
        files[source_path(n)] = render_section(n, route, old_segments[n], edition)
    for url in sorted(verified):
        asset = media[url]
        pinned(root / 'public' / url.lstrip('/'), asset['sha256'])
    return files, app_aliases


def render_section(number, route, earlier, edition):
    """Project exact source fields, retaining rich, offset-bound XHTML separately."""
    native = route['url']
    plain = f'{PLAIN}/{number}/'
    title = route['title']
    hebrew = route['hebrewTitle']
    raw: dict[str, Any] = dict(schema='lh18-layered-plain-v1', bookId=BOOK, part=PART, torah=number,
               plainUrl=plain, sourceUrl=native, editionProjectionSHA256=PROJECTION_SHA, volumeContentsUrl=VOLUME,
               sourceQualification=CREDIT, **{key: value for key, value in route.items() if key != 'legacyAnnotationContext'})
    txt = [title, hebrew, 'Source: ' + ORIGIN + native, CREDIT, 'Volume contents: ' + ORIGIN + VOLUME, '']
    md = ['# ' + ' '.join(title.splitlines()), hebrew, '[Human Reader](' + native + ')', CREDIT,
          '[Volume contents](' + VOLUME + ')', '']
    teaching, toc = [], []
    for member in route['members'].values():
        teaching.append(f'<span id="{escape(member["anchor"])}"></span>')
    for row in route['segments']:
        anchor = row['canonicalAnchor']
        role = row['sourceRole']
        number_label = row['sourceReference']
        label = f'[{number_label}]' if number_label is not None else ROLES[role]
        toc.append(f'<li><a href="#{escape(anchor)}">{escape(label)}</a></li>')
        txt.extend([label, 'Source row: ' + ORIGIN + native + '#' + anchor])
        md.extend([f'### {label}', f'[Source row]({native}#{anchor})', ''])
        teaching.append(f'<section class="record" id="{escape(anchor)}" data-source-role="{escape(role)}">'
                        f'<span id="seg-{escape(row["index"])}"></span><h2>{escape(label)}</h2>')
        for lang, field, direction in LANGUAGES:
            coord = row['sourceCoordinates'][lang]
            prefix = lang.upper() + ':'
            if coord is None:
                continue  # An absent language is not a new source row.
            literal = coord.get('markerLiteral', '') + row[field]
            txt.extend([prefix, literal, ''])
            md.extend([f'**{prefix}**', '', literal, ''])
            layout = route['layout']['before'].get(row['index'], {}).get(lang, [])
            before = ''.join(block['html'] for block in layout)
            teaching.append(f'<div class="side" lang="{lang}" dir="{direction}">{before}{route["views"][anchor][lang]}</div>')
        notes = row['sourceFootnotes']
        if notes:
            note_heading = 'Source notes — separate from teaching'
            txt.append(note_heading)
            md.extend(['#### ' + note_heading, ''])
            teaching.append(f'<aside class="notes"><h3>{note_heading}</h3>')
            for note in notes:
                lang = note['language']
                label = f'{lang.upper()} note {note["number"]}'
                text = note['text']
                href, call = note['href'], note['callHref']
                txt.extend([label, text, 'Definition: ' + ORIGIN + href, 'Call: ' + ORIGIN + call, ''])
                md.extend([f'[{label}]({href}) · [Call]({call})', '', f'<div lang="{lang}" dir="auto">{escape(text)}</div>', ''])
                teaching.append(f'<section lang="{lang}" dir="auto"><h4><a href="{escape(href)}">{escape(label)}</a>'
                                f' · <a href="{escape(call)}">Source call</a></h4><p>{escape(text)}</p></section>')
            teaching.append('</aside>')
        teaching.append('</section>')
    for blocks in route['layout']['after'].values():
        teaching.extend(block['html'] for block in blocks)

    editorial = []
    aid = route['aid']
    heading = 'Editorial summary and study aids — separate from teaching'
    toc.append(f'<li><a href="#{escape(aid["anchor"])}">{heading}</a></li>')
    editorial.append(f'<aside class="editorial" id="{escape(aid["anchor"])}"><h2>{heading}</h2>')
    txt.extend([heading, 'Source: ' + ORIGIN + route['aidUrl'], ''])
    md.extend(['## ' + heading, f'[Source]({route["aidUrl"]})', ''])
    diagrams = {item['image']: item for item in aid['diagrams']}
    for block in aid['blocks']:
        editorial.append(block['html'])
        if block['block'] in diagrams:
            diagram = diagrams[block['block']]
            url = diagram['asset']['url']
            txt.extend([diagram['alt'], ORIGIN + url, ''])
            md.extend([f'<a href="{escape(url)}">{escape(diagram["alt"])}</a>', ''])
        elif block['text']:
            line = block['text']
            txt.extend([line, ''])
            md.extend([('### ' if block['role'] == 'study_aid_heading' else '') + line, ''])
    editorial.append('</aside>')

    if route['signoff'] or route['printSignoff']:
        heading = 'Publication signoff — separate from teaching and study aids'
        editorial.append(f'<aside class="signoff"><h2>{heading}</h2>')
        txt.extend([heading, ''])
        md.extend(['## ' + heading, ''])
        for block in route['signoff']:
            editorial.append(block['html'])
            for img in ET.fromstring(block['html']).iter('img'):
                txt.extend(['Kindle ornament: ' + block['text'], ORIGIN + img.attrib['src'], ''])
                md.extend([f'Kindle ornament: [{block["text"]}]({img.attrib["src"]})', ''])
        if print_signoff := route['printSignoff']:
            url = print_signoff['asset']['url']
            lines = print_signoff['lines']
            txt.extend(['Print signoff:', *lines, ORIGIN + url, ''])
            md.extend([f'[Print signoff component]({url})', '', *lines, ''])
            editorial.append(f'<p>Print signoff: <a href="{escape(url)}">ornament component</a><br>'
                             + '<br>'.join(escape(line) for line in lines) + '</p>')
        editorial.append('</aside>')

    # The separate attributed supplement follows 3/73 in the edition. Link its
    # actual native catalogue; none of its texts become a numeric teaching row.
    if number == '73':
        supplement = edition['supplements']['chanuka-supplement']
        relation = {'title': supplement['title'], 'url': supplement['url'], 'relation': 'separate_supplement'}
        raw['relatedMaterial'] = [relation]
        editorial.append(f'<aside><h2>Separately attributed supplement</h2><p><a href="{escape(supplement["url"])}">'
                         f'{escape(supplement["title"])}</a></p></aside>')
        txt.extend(['Separately attributed supplement:', supplement['title'], ORIGIN + supplement['url'], ''])
        md.extend(['## Separately attributed supplement', f'[{supplement["title"]}]({supplement["url"]})', ''])

    # Reuse the genuine earlier plain projection, not the new reference number.
    # These anchors are outside current text and never in TXT, MD, JSON or full text.
    history = []
    for row in earlier:
        index = row['index']
        history.append(f'<section id="segment-{index}" class="earlier"><h3>Earlier segment {index}</h3>'
                       f'<p><a href="{native}#seg-{index}">Earlier context in Human Reader</a></p>')
        for lang, _, direction in LANGUAGES:
            if row[lang]:
                history.append(f'<div lang="{lang}" dir="{direction}">{escape(row[lang])}</div>')
        history.append('</section>')
    if number == '80':
        history.append(f'<p><a href="{PLAIN}/{HISTORICAL}/">Distinct retained historical Part 3 / 81 export</a></p>')
    page = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)} — Plain Text</title><link rel="canonical" href="{ORIGIN}{native}">
<link rel="alternate" type="text/plain" href="{plain}index.txt"><link rel="alternate" type="text/markdown" href="{plain}index.md"><link rel="alternate" type="application/json" href="{plain}index.json">
<style>body{{font:1.05rem/1.65 system-ui,sans-serif;max-width:66rem;padding:1rem;margin:auto}}.record,.editorial,.signoff,.earlier{{border-top:1px solid #777;padding:1rem 0}}.side,p,.earlier div{{white-space:pre-wrap;overflow-wrap:anywhere}}[lang=he]{{font-size:1.2rem}}.notes{{border-inline-start:3px solid #555;padding-inline-start:.7rem}}img{{max-width:100%;height:auto}}a{{color:#163e80}}</style></head><body>
<header><h1>{escape(title)}</h1><p lang="he" dir="rtl">{escape(hebrew)}</p><p>{CREDIT}</p><nav><a href="{native}">Human Reader</a> · <a href="{VOLUME}">Volume contents and supplements</a> · <a href="{plain}index.txt">TXT</a> · <a href="{plain}index.md">Markdown</a> · <a href="{plain}index.json">JSON</a> · <a href="#earlier-reader-context">Earlier plain URLs</a></nav></header>
<nav aria-label="Source contents"><ol>{''.join(toc)}</ol></nav><main>{''.join(teaching)}{''.join(editorial)}</main>
<aside id="earlier-reader-context" data-nosnippet><h2>Earlier plain fragments — historical context, not Volume 18</h2><p>These links retain their earlier text. No alignment to the corrected teaching is asserted.</p>{''.join(history)}</aside></body></html>
'''
    files = {'index.txt': '\n'.join(txt).rstrip('\n') + '\n', 'index.md': '\n'.join(md).rstrip('\n') + '\n',
             'index.html': page, 'index.json': json.dumps(raw, ensure_ascii=False, indent=2) + '\n'}
    entry = dict(bookId=BOOK, part=PART, torah=number, title=' '.join(title.split()), hebrewTitle=' '.join(hebrew.split()),
                 url=plain, sourceUrl=native, segments=len(route['segments']),
                 editionProjectionSHA256=PROJECTION_SHA,
                 sectionSHA256={name: sha256(value.encode('utf-8')).hexdigest() for name, value in files.items()})
    return files, entry


def write_section(out_dir, binding):
    files, entry = binding
    out = out_dir / BOOK / PART / entry['torah']
    out.mkdir(parents=True, exist_ok=True)
    for name, value in files.items():
        (out / name).write_bytes(value.encode('utf-8'))
    return entry


def aggregate(rows, entry_sources):
    """Close Part 3 with its current V18 block, preserving all other relative order."""
    current = {source_path(n).as_posix(): n for n in NUMBERS}
    historical = source_path(HISTORICAL).as_posix()
    found, legacy, other = {}, [], []
    for row in rows:
        physical = entry_sources.get(id(row))
        if physical in current:
            n = current[physical]
            require(n not in found and row['url'] == f'{PLAIN}/{n}/', f'aggregate owner {n}')
            found[n] = row
        elif physical == historical:
            require(row['url'] == f'{PLAIN}/{HISTORICAL}/', 'historical aggregate owner')
            legacy.append(row)
        else:
            other.append(row)
    require(set(found) == set(NUMBERS) and len(legacy) == 1, 'incomplete aggregate membership')
    at = next((i for i, row in enumerate(other) if row['part'] > PART), len(other))
    previous = other[:at]
    return previous + [found[n] for n in NUMBERS] + other[at:]


def add_historical_book_link(path):
    with path.open('ab') as stream:
        stream.write(f'\n<aside><h2>Historical compatibility</h2><p><a href="{PLAIN}/{HISTORICAL}/">Part 3 / 81 — earlier Reader text</a> (not part of the complete book).</p></aside>\n'.encode('utf-8'))
