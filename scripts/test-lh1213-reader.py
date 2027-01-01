"""Offline projection, storage, note, media, search and four-format export checks."""
from pathlib import Path
import json, tempfile
from types import SimpleNamespace
from collections import Counter
from hashlib import sha256
import lh1213_edition as e
from lh_publication_exports import write_publication

root = Path(__file__).resolve().parents[1]
chapters = e.qualified(root)
with tempfile.TemporaryDirectory() as tmp:
    reader = Path(tmp)
    bindings = {e.ROUTES[url].relative_to('public/reader'): value for url,value in chapters.items()}
    assert not e.plain_aliases(reader, bindings)
    expected = set()
    for owner,(chapter,_) in bindings.items():
        alias = owner.with_name(f"torah-{chapter['url'].split('/')[-1]}.json")
        expected.add(alias)
        (reader / alias).parent.mkdir(parents=True, exist_ok=True)
        (reader / alias).write_bytes((root / 'public/reader' / owner).read_bytes())
    assert e.plain_aliases(reader, bindings) == expected
    wrong = reader / e.BOOK / 'part-3/torah-1.json'
    other = wrong.with_name('torah-2.json')
    wrong.write_bytes(other.read_bytes())
    try: e.plain_aliases(reader, bindings)
    except ValueError as exc: assert 'unrecognized app alias' in str(exc)
    else: raise AssertionError('Wrong-owner copy admitted')
docs = e.search_documents(root, [SimpleNamespace(route=u,source=root/p) for u,p in e.ROUTES.items()])
he,en = ([d.light_document(lang) for d in docs.values()] for lang in ('he','en'))
assert e.checked_light_catalogs(root,he,en) == docs
for stale in ([dict(he[0],v1213='stale'),*he[1:]],he[:-1],[*he,he[0]]):
    try: e.checked_light_catalogs(root,stale,en)
    except ValueError: pass
    else: raise AssertionError('Stale catalog admitted')
seen = Counter()
limits = [100,111,118,170,178,266,403,553,100,102,109,125,176,297,379]
with tempfile.TemporaryDirectory() as tmp:
    for url,(chapter,pins) in chapters.items():
        num=url.split('/')[-1]; i=int(num)-1+int(int(num)>7)
        rows=chapter['segments']; unit,=chapter['units']; old=json.loads((root/e.ROUTES[url]).read_bytes())
        assert set(chapter['legacyReferences']) == {str(x['index']) for x in old['segments']}
        assert unit['refs']==list(range(limits[i],limits[i+1]))==[x[1] for x in docs[url].locations]
        assert [x['index'] for x in rows if x['sourceReference']] == [x[0] for x in docs[url].locations]
        entry=write_publication(Path(tmp),e.plain_data(chapter,pins),e.BOOK,e.PART,num,url)
        e.label_plain_export(Path(tmp),num,entry)
        assert entry['editionVolume']==chapter['volume'] and entry['segments']==len(rows)
        plain=(Path(tmp)/e.BOOK/e.PART/num/'index.txt').read_text()
        markup=(Path(tmp)/e.BOOK/e.PART/num/'index.html').read_text()
        assert entry['sourceUrl'] == url
        assert markup.count(f'<link rel="canonical" href="https://ajew.org{url}/">') == 1
        assert markup.count(f'<meta property="og:url" content="https://ajew.org{url}/">') == 1
        assert sha256(markup.encode()).hexdigest() == entry['sectionSHA256']['index.html']
        assert markup.count('<table ')==sum('table' in r for r in unit['aid'])
        seen.update(routes=1, intervals=len(unit['refs']), aids=len(unit['aid']), formats=len(entry['sectionSHA256']))
        for row in rows:
            for lang,key in [('he','he_nikud'),('en','en')]:
                assert row[key] and row[key] in plain, (num,row['index'],key)
                for part in row['parts'][lang]:
                    if part['marker']: assert int(part['marker'].split('[')[1].split(']')[0])==row['sourceReference']
            for note in row['sourceQualifications']:
                assert note['text'].strip() and note['text'] in plain
                seen['notes']+=1
        for part in unit['aid']+[p for s in rows for lang in s['parts'].values() for p in lang]:
            if part.get('table'): seen['tables']+=1
            for image in part['images']:
                assert sha256((root/'public'/image['url'][1:]).read_bytes()).hexdigest()==image['sha256']
                assert image['url'] in markup and image['url'] in plain
                seen['images']+=1
print(json.dumps(seen))
