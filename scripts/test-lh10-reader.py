#!/usr/bin/env python3
"""Replay Volume 10 source, HTML and search/plain owner contracts (requires lxml for HTML)."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
from urllib.request import urlopen
from urllib.parse import urlsplit
from zipfile import ZipFile

from lxml import etree, html
import lh10_edition as edition
from lh_publication_exports import write_publication
from reader_plain_navigation import harden_section_links

ROOT = Path(__file__).resolve().parents[1]
HOME = '/reader/likutay-halachos/volume-10'
W = {'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
CUTS = [100,102,111,116,134,150,174,304]
SEAMS = {'purim-outline': (190,191,563,308), 'evening-prayer': (275,276,814,500),
         'first-outline': (290,291,874,538), 'second-outline': (298,299,887,552)}


def independent_source(path, pin):
    assert sha256(path.read_bytes()).hexdigest() == pin
    with ZipFile(path) as pack:
        assert pack.testzip() is None
        doc = etree.fromstring(pack.read('word/document.xml'))
    rows = []
    for p in doc.xpath('/w:document/w:body/w:p', namespaces=W):
        payload = p.xpath('.//w:r/w:t | .//w:r/w:tab | .//w:r/w:br | .//w:r/w:cr | .//w:r/w:noBreakHyphen | .//w:r/w:softHyphen', namespaces=W)
        other = {'tab':'\t', 'br':'\n', 'cr':'\n', 'noBreakHyphen':'‑', 'softHyphen':'\u00ad'}
        text = ''.join(other.get(etree.QName(n).localname, n.text or '') for n in payload
                       if not (etree.QName(n).localname == 'br' and n.get('{'+W['w']+'}type') in ('page','column')))
        style = p.xpath('string(w:pPr/w:pStyle/@w:val)', namespaces=W)
        rows.append((text,style))
    return rows


def test(args):
    selected = edition.qualified(ROOT)
    source = json.loads((ROOT/edition.PROJECTION).read_bytes())
    body = {lang:independent_source(args.publication/'Masters'/f'LH 10 - {language}.docx',source['pins'][lang])
            for lang,language in [('en','English'),('he','Hebrew')]} if args.publication else {}
    observed={}; expected_ids={}; target_links=[]; notes=[]; figures=[]; retained=0; mapped=0; counts=Counter()
    def fetch(path):
        with urlopen(args.url+path, timeout=25) as response:
            assert response.status == 200
            return response.read()
    def page(path):
        if path not in observed:
            observed[path] = html.fromstring(fetch(path))
        return observed[path]
    def expect(path, identifier):
        assert identifier not in expected_ids.setdefault(path,set()), (path,identifier)
        expected_ids[path].add(identifier)
    def spots(path, part, rendered=True):
        for offset, anchor, raw in part.get('anchors',[]):
            assert offset == max(0,raw-len(part['marker']))
            if rendered: expect(path, anchor)
        for a,b,href in part.get('links',[]):
            assert 0 <= a < b <= len(part['text']) and part['text'][a:b].strip(), (path,part['p'])
            if rendered: target_links.append((path, href, part['text'][a:b]))
    def text_holds(lang, part):
        if body:
            assert body[lang][part['p']][0] == part['marker']+part['text'], (lang,part['p'],repr(body[lang][part['p']][0][:50]),repr(part['text'][:50]))
    docs = edition.search_documents(ROOT,[SimpleNamespace(route=url,source=ROOT / p) for url,p in edition.ROUTES.items()])
    en,he = ([doc.light_document(lang) for doc in docs.values()] for lang in ('en','he'))
    assert set(edition.checked_light_catalogs(ROOT,he,en)) == set(edition.ROUTES)
    for stale in ([dict(he[0],v10='stale'),*he[1:]], he[:-1], [*he,he[0]]):
        try: edition.checked_light_catalogs(ROOT,stale,en)
        except ValueError: pass
        else: raise AssertionError('A stale or duplicate search catalog was accepted')
    with tempfile.TemporaryDirectory(prefix='lh10-plain-') as out:
        for i,(path,(chapter,pins)) in enumerate(selected.items()):
            number = str(38+i)
            rows = chapter['segments']
            refs = [r['sourceReference'] for r in rows if r['sourceReference'] is not None]
            assert refs == list(range(CUTS[i],CUTS[i+1])) == [m[1] for m in docs[path].locations]
            counts['references'] += len(refs)
            old = json.loads((ROOT / edition.ROUTES[path]).read_bytes())
            assert set(chapter['legacyReferences']) == {str(s['index']) for s in old['segments']}
            for segment in old['segments']:
                expect(path, f'seg-{segment["index"]}')
                candidates = chapter['legacyReferences'][str(segment['index'])]
                assert set(candidates) <= set(refs)
                retained += 1
                mapped += bool(candidates)
            ids = [row['canonicalAnchor'] for row in rows]
            for seam, (before, after, en_p,he_p) in SEAMS.items():
                if number != '44': continue
                j = ids.index(f'lh10-{seam}')
                assert (rows[j-1]['sourceReference'],rows[j+1]['sourceReference']) == (before,after)
                assert (rows[j]['parts']['en'][0]['p'],rows[j]['parts']['he'][0]['p']) == (en_p,he_p)
            previous = dict(en=-1,he=-1)
            for row in rows:
                expect(path,row['canonicalAnchor'])
                expect(path,'seg-'+row['index'])
                for lang, parts in row['parts'].items():
                    for part in parts:
                        assert part['p'] > previous[lang]
                        previous[lang] = part['p']
                        text_holds(lang,part)
                        spots(path,part)
                        if args.url:
                            node, = page(path).xpath(f'//*[@data-source-owner="{row["sourceOwner"]}"]/*[@lang="{lang}"]//*[@data-lh10-source-line="{part["p"]}"]')
                            assert node.text_content() == part['text'], (path,lang,part['p'])
                for note in row['sourceQualifications']:
                    notes.append((row['sourceReference'],note))
                    expect(path,note['id'])
                    if note['kind'] == 'translator':
                        spots(path,note)
                        text_holds('en',note)
                    elif args.url:
                        fragment='lh10-spot-'+note['at']
                        cue,=page(path).xpath(f'//*[@id="{fragment}"]/following-sibling::*[1]')
                        assert cue.get('href') == '#'+note['id']
                        assert cue.getparent().get('data-lh10-source-line') in ('473','859')
                        back,=page(path).xpath(f'//*[@id="{note["id"]}"]/a')
                        assert back.get('href') == '#'+fragment
            if body:
                for aid in chapter['aid']:
                    assert body['en'][aid['p']][0] == aid['text']
            for aid in chapter['aid']:
                figures.extend(image['url'] for image in aid['images'])
            entry = write_publication(Path(out),edition.plain_data(chapter,pins),edition.BOOK,edition.PART,number,path)
            harden_section_links(Path(out), [entry])
            edition.label_plain_export(Path(out),number,entry)
            raw = json.loads((Path(out)/edition.BOOK/edition.PART/number/'index.json').read_bytes())
            assert raw['segments'] == rows and entry['segments'] == len(rows) and entry['editionVolume'] == 10
            assert 'legacyAnnotationContext' not in raw
            if args.url:
                transport = json.loads(page(path).xpath('//*[@id="lh-publication-data"]/text()')[0])
                assert transport['segments'] == rows
                for context, segment in zip(transport['legacyAnnotationContext'],old['segments'],strict=True):
                    assert context['originalContext'] == segment
                    assert context['noteKey'] == old['id']+':'+str(segment['index'])
    author = [(r,n['at']) for r,n in notes if n['kind']=='author']
    assert author == [(167,'P135G10T0837'),(287,'P135G10T0754')]
    counts.update({'translator_notes':sum(note['kind']=='translator' for _,note in notes),
                   'author_citations':len(author), 'legacy_anchors':retained,'legacy_with_overlap':mapped,'diagrams':len(figures)})
    assert len(figures) == len(set(figures)) == 14
    directory_sections = page(HOME).xpath('//a/@href') if args.url else []
    for slug, apparatus in source['ancillary'].items():
        path=HOME+'/'+slug
        rendered = slug in {'tikun-haklali', 'short-prayer', 'holy-yearning-soul-factory', 'rabbi-nachman-s-personal-attention'}
        if args.url and rendered:
            assert path+'/' in directory_sections
            assert page(path).xpath('string(//main[@data-lh10-apparatus]/h1)') == apparatus['title']
        elif args.url:
            assert path+'/' not in directory_sections and path not in directory_sections
            assert page(path+'/').xpath('//*[@data-lh10-directory]')
            assert not page(path+'/').xpath('//*[@data-lh10-apparatus]')
        for position, part in enumerate(apparatus['rows']):
            text_holds('en',part)
            spots(path,part,rendered)
            if args.url and rendered and (part['text'] or part['anchors']):
                element, = page(path).xpath(f'//*[@id="lh10-print-{part["p"]}"]')
                expected_text = '' if position == 0 and part['text'] == apparatus['title'] else part['text']
                assert element.text_content() == expected_text, (slug,part['p'])
            figures.extend(image['url'] for image in part['images'])
    assert len(figures) == len(set(figures)) == 15
    for name in figures:
        raw=(ROOT / 'public' / name.lstrip('/')).read_bytes()
        assert raw.startswith((b'\x89PNG\r\n\x1a\n',b'\xff\xd8'))
        if args.url: assert fetch(name) == raw
    if args.url:
        for path, expected in expected_ids.items():
            ids = Counter(page(path).xpath('//*[@id]/@id'))
            assert all(ids[i] == 1 for i in expected), (path,[i for i in expected if ids[i]!=1][:4])
        for path, href, _ in target_links:
            url = urlsplit(href)
            assert url.fragment in expected_ids[url.path], (path,href)
        for path in {p for p,_,_ in target_links}:
            wanted = Counter(href for src,href,_ in target_links if src == path)
            actual = Counter(page(path).xpath('//a/@href'))
            assert not wanted-actual, (path,(wanted-actual).most_common(3))
        assert page(HOME).xpath('//*[@data-lh10-directory]')
        assert page(HOME+'/front-matter').xpath('//*[@data-lh10-apparatus="front-matter"]')
        assert page(HOME+'/reading-companion').xpath('//*[@data-lh10-apparatus="reading-companion"]')
        assert page('/reader/likutay-halachos/2').xpath(f'//a[@href="{HOME}/"]')
        assert json.loads(page('/search-enhanced').xpath('//*[@id="lh10-search-pin"]/text()')[0]) == edition.PIN
        for n in (37,45):
            assert not page(f'/reader/likutay-halachos/2/{n}').xpath('//*[@data-lh-publication="lh-volume-10-published-bilingual"]')
    counts.update({'companion_notes':len(source['companion']['entries']), 'apparatus_pages':len(source['ancillary']), 'internal_links':len(target_links), 'rendered_pages':len(observed)})
    print(json.dumps(dict(counts),sort_keys=True))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--publication',type=Path)
    parser.add_argument('--url',help='Astro dev origin; validates actual HTML and assets')
    test(parser.parse_args())
