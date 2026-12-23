#!/usr/bin/env python3
"""Independently verify approved Volume 11 source, exports and actual Astro HTML (lxml)."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
from runpy import run_path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from urllib.parse import urlsplit
from urllib.request import urlopen
from zipfile import ZipFile

from lxml import etree, html
import lh11_edition as edition
from lh_publication_exports import write_publication
from reader_plain_navigation import harden_section_links

ROOT = Path(__file__).resolve().parents[1]
HOME = '/reader/likutay-halachos'
DIRECTORY = HOME+'/volume-11'
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
RANGES = {'45': range(100,105), '46': range(105,113), '47': range(113,119), '48': (*range(119,185),*range(187,203))}


def test(source, origin):
    independent = run_path(str(Path(__file__).with_name('test-lh10-reader.py')))['independent_source']
    decoded = json.loads((ROOT/edition.PROJECTION).read_bytes())
    qualified = edition.qualified(ROOT)
    exact = {}; xml = {}; releases = {}; relationships = {}
    for lang, name in [('en','English'),('he','Hebrew')]:
        path = source/f'LH 11 - {name}.docx'
        exact[lang] = independent(path,decoded['pins'][lang])
        with ZipFile(path) as doc:
            xml[lang] = etree.fromstring(doc.read('word/document.xml')).find(W+'body')
            releases[lang] = {n:doc.read(n) for n in doc.namelist() if n.startswith('word/media/')}
            relationships[lang] = {e.get('Id'):e.get('Target') for e in etree.fromstring(doc.read('word/_rels/document.xml.rels'))}
    pages, wants, seen = {}, {}, Counter()
    membership = {'en': set(), 'he': set()}
    def fetch(path):
        with urlopen(origin+path,timeout=35) as result:
            assert result.status == 200, path
            return result.read()
    def page(path):
        path = path.rstrip('/')+'/'
        if path not in pages:
            pages[path] = html.fromstring(fetch(path))
        return pages[path]
    def node(path,xpath):
        nodes = page(path).xpath(xpath)
        assert len(nodes) == 1, (path,xpath,len(nodes))
        return nodes[0]
    def element(path,id):
        return node(path,f'//*[@id="{id}"]')
    def piece(path, part, lang, selector=None, *, rendered=True):
        p = part['p']; text = part['text']; marker = part['marker']
        saved = exact[lang][p][0]
        visible = saved
        if (lang,p) == ('en',848):
            # Independently verified live PAGEREF and final PDF p. 133 give
            # printed folio 45 for exactly this saved Minuchos 29b field.
            assert path == DIRECTORY+'/index-of-talmud-references' and not marker
            assert saved.startswith('Minuchos 29b — ') and saved.endswith('\xa0page\xa046')
            hyperlink, = xml[lang][p].findall('.//'+W+'hyperlink')
            assert hyperlink.get(W+'anchor') == 'P135G11T0267'
            assert [n.text for n in hyperlink.iter(W+'instrText')] == [' PAGEREF P135G11T0267 \\h ']
            assert [n.text for n in hyperlink.iter(W+'t')][-1] == '46'
            assert part['links'] == [[0,len(saved),HOME+'/2/48/#lh11-spot-P135G11T0267']]
            visible = saved[:-1]+'5'
            seen['approved_folio_exceptions'] += 1
        assert visible == marker+text, (lang,p,repr(visible[:125]),repr((marker+text)[:125]))
        assert p not in membership[lang], (lang,p,'duplicate physical paragraph')
        membership[lang].add(p)
        seen['source_paragraphs'] += 1
        if origin and rendered and selector:
            assert node(path,selector).text_content() == text, (path,lang,p,selector)
        for a, target, raw in part['anchors']:
            assert a == raw-len(marker)
            assert len(xml[lang][p].xpath(f'.//w:bookmarkStart[@w:name="{target.removeprefix("lh11-spot-")}"]', namespaces={'w':W[1:-1]})) == 1
            if origin and rendered:
                element(path,target)
        link_nodes = xml[lang][p].findall('.//'+W+'hyperlink')
        assert len(link_nodes) == len(part['links']), (lang,p)
        for original, (a,b,href) in zip(link_nodes,part['links'],strict=True):
            runs = original.xpath('.//w:r/*[self::w:t or self::w:tab or self::w:br or self::w:cr or self::w:noBreakHyphen or self::w:softHyphen]', namespaces={'w':W[1:-1]})
            separators = {'tab':'\t','br':'\n','cr':'\n','noBreakHyphen':'‑','softHyphen':'\u00ad'}
            label = ''.join(separators.get(etree.QName(n).localname,n.text or '') for n in runs)
            assert saved[len(marker)+a:len(marker)+b] == label and text[a:b] == visible[len(marker)+a:len(marker)+b], (lang,p,href)
            if anchor := original.get(W+'anchor'):
                url = urlsplit(href)
                assert url.fragment == 'lh11-spot-'+anchor
                if origin:
                    element(url.path,url.fragment)
                if rendered: wants.setdefault(path,Counter())[href] += 1
                seen['internal_occurrence_links'] += 1
            else:
                assert href == relationships[lang][original.get(R+'id')]
    docs = edition.search_documents(ROOT,[SimpleNamespace(route=u,source=ROOT/p) for u,p in edition.ROUTES.items()])
    for routed in [docs]:
        he,en = ([d.light_document(lang) for d in routed.values()] for lang in ('he','en'))
        assert edition.checked_light_catalogs(ROOT,he,en) == routed
        for stale in ([dict(he[0],v11='stale'),*he[1:]],he[:-1],[*he,he[0]]):
            try: edition.checked_light_catalogs(ROOT,stale,en)
            except ValueError: pass
            else: raise AssertionError('Stale search data admitted')
    with TemporaryDirectory(prefix='lh11-plain-') as tmp:
        for url, (chapter,pins) in qualified.items():
            number=url.rsplit('/',1)[-1]; rows=chapter['segments']; old=json.loads((ROOT/edition.ROUTES[url]).read_bytes())
            refs=list(RANGES[number]); assert refs == [s['sourceReference'] for s in rows if s['sourceReference'] is not None] == [m[1] for m in docs[url].locations]
            seen['shared_source_intervals'] += len(refs)
            assert set(chapter['legacyReferences']) == {str(s['index']) for s in old['segments']}
            if origin:
                transport=json.loads(node(url,'//*[@id="lh-publication-data"]').text_content())
                assert transport['segments'] == rows
                for context,segment in zip(transport['legacyAnnotationContext'],old['segments'],strict=True):
                    assert context['originalContext'] == segment and context['noteKey'] == old['id']+':'+str(segment['index'])
                    element(url,'seg-'+str(segment['index']))
                    seen['legacy_anchors']+=1
                assert node(url,f'//a[@href="{DIRECTORY}/"][contains(.,"contents & supplements")]') is not None
            for row in rows:
                if origin:
                    element(url,row['canonicalAnchor']); element(url,'seg-'+row['index'])
                for lang, parts in row['parts'].items():
                    for part in parts:
                        piece(url,part,lang,f'//*[@id="seg-{row["index"]}"]/*[@lang="{lang}"]//*[@data-lh11-source-line="{part["p"]}"]')
                if row['relatedTeaching']:
                    assert row['relatedTeaching'] in {HOME+'/2/43/',HOME+'/2/44/'}
                    if origin: node(url,f'//*[@id="seg-{row["index"]}"]/a[@href="{row["relatedTeaching"]}"]')
                    seen['source_notices']+=1
                for note in row['sourceQualifications']:
                    assert exact['en'][note['p']][1] == 'Note'
                    assert note['afterParagraph'] == max(p['p'] for p in row['parts']['en'] if p['p']<note['p'])
                    piece(url,note,'en',f'//*[@id="{note["id"]}"]/*[@data-lh11-note-body]')
                    if origin:
                        assert element(url,note['id']+'-call').get('href') == '#'+note['id']
                        assert element(url,note['id']).xpath('./a/@href') == ['#'+note['id']+'-call']
                    seen['translator_notes']+=1
            for unit in chapter['units']:
                seen['units']+=1
                if origin: element(url,unit['aidAnchor'])
                for aid in unit['aid']:
                    piece(url,aid,'en',f'//*[@data-lh11-aid-line="{aid["p"]}"]' if aid['text'] else None)
                    originals=list(xml['en'][aid['p']].iter(A+'blip'))
                    for image, original in zip(aid['images'],originals,strict=True):
                        url_asset=image['url']
                        expected=releases['en']['word/'+relationships['en'][original.get(R+'embed')]]
                        assert sha256(expected).hexdigest() == image['sha256']
                        assert expected == (ROOT/'public'/url_asset.lstrip('/')).read_bytes()
                        if origin:
                            assert fetch(url_asset) == expected
                            display=node(url,f'//*[@id="{unit["aidAnchor"]}"]//img[@src="{url_asset}"]')
                            assert display.get('alt') == image['title'] and display.get('width') == str(image['width'])
                        seen['diagrams']+=1
            out=Path(tmp)
            entry=write_publication(out,edition.plain_data(chapter,pins),edition.BOOK,edition.PART,number,url)
            harden_section_links(out,[entry]); edition.label_plain_export(out,number,entry)
            folder=out/edition.BOOK/edition.PART/number
            assert json.loads((folder/'index.json').read_bytes())['segments'] == rows
            for filename,digest in entry['sectionSHA256'].items():
                assert sha256((folder/filename).read_bytes()).hexdigest() == digest
                seen['plain_artifacts']+=1
    for slug, section in decoded['ancillary'].items():
        path=DIRECTORY+'/'+slug
        for i, part in enumerate(section['rows']):
            if not i: assert part['text'] == section['title'] and not part['anchors'] and not part['links']
            piece(path,part,'en',rendered=False)
        if origin:
            assert page(path).xpath('//*[@data-lh11-directory]')
            assert not page(path).xpath('//*[@data-lh11-apparatus]')
        seen['indexes']+=1
    for lang, parts in decoded['front'].items():
        for part in parts: piece(DIRECTORY+'/front-matter',part,lang,f'//section[@lang="{lang}"]//*[@data-lh11-front-line="{part["p"]}"]')
    for lang, start, stop in [('en',102,940),('he',70,358)]:
        expected = {p for p in range(start,stop) if exact[lang][p][0].strip() or next(xml[lang][p].iter(A+'blip'),None) is not None}
        actual = {p for p in membership[lang] if p >= start}
        assert actual == expected, (lang,expected-actual,actual-expected)
        assert not any(n for p in range(start,stop) for n in xml[lang][p].findall('.//'+W+'footnoteReference'))
    if origin:
        for path, links in wants.items():
            assert not links-Counter(page(path).xpath('//a/@href')), path
        directory = page(DIRECTORY)
        for slug in decoded['ancillary']:
            assert all(link.rstrip('/') != DIRECTORY+'/'+slug for link in directory.xpath('//a/@href'))
        assert directory.xpath(f'//a[@href="{DIRECTORY}/conclusion/"]')
        assert directory.xpath('//a[@href="/reader/yisroel-karduner/2/"]')
        assert page('/reader/yisroel-karduner/2').xpath('//a[@href="/reader/yisroel-karduner/2/1/"]')
        for ch,_ in qualified.values():
            for unit in ch['units']:
                for key in ('anchor','aidAnchor'):
                    assert directory.xpath(f'//a[@href="{ch["url"]}/#{unit[key]}"]')
                    element(ch['url'],unit[key])
        assert page(HOME+'/2').xpath(f'//a[@href="{DIRECTORY}/"]')
        assert not page(HOME+'/2/44').xpath('//*[@data-lh-publication="lh-volume-11-published-bilingual"]')
        assert json.loads(node('/search-enhanced','//*[@id="lh11-search-pin"]').text_content()) == edition.PIN
    assert all(seen[k]==v for k,v in dict(units=6,shared_source_intervals=101,source_notices=2,translator_notes=8,diagrams=12,indexes=6,plain_artifacts=16,approved_folio_exceptions=1).items()), seen
    print(json.dumps(dict(seen,rendered_pages=len(pages)),sort_keys=True))


if __name__ == '__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('source',type=Path)
    cli.add_argument('--url',help='Actual Astro dev server origin')
    args=cli.parse_args()
    test(args.source,args.url)
