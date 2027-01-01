"""Build the Part 3 Shabbos and Techumin editions from the four selected masters."""
import json, re, sys, runpy
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from collections import defaultdict

ROOT = Path(__file__).resolve().parents[1]
base = runpy.run_path(str(ROOT/'scripts/lh10-reader.py'))
W, sha, projection, concordance, POINTS = (base[k] for k in ('W','sha','projection','concordance','POINTS'))
PINS = {'12': {'en': '5ab05aea774a1a244d28524b332d6f1fa91c3afe2bcfba97af95c2ba2b851530', 'he': '348d4e6f629059905f21cc751065cecf4f72e84ffcec09b0679ca559a1c8947e'}, '13': {'en': '7cff614b7ba1c826ab728009a52494399863342e03361398e83d8c21881c1e46', 'he': '76a7975381f07ba23134f535816b2879f60a5c5f81ccdc5a4abdd9c9761d85e1'}}
HOME = '/reader/likutay-halachos/3'
MARK = re.compile(r'^\u200e?\[(\d+)\]\u200e?[\t\u2003]')
# Physical paragraph indices; separate table positions are retained in the aid stream.
START = {'12': ([95,132,164,253,282,414,621,879], [55,69,78,143,152,259,441,672], [109,141,229,262,389,596,852]),
         '13': ([73,98,130,172,272,464,606], [55,59,69,89,166,335,452], [76,107,149,248,440,581])}


def extract(v, lang, path):
    assert sha(path.read_bytes()) == PINS[v][lang]
    with ZipFile(path) as z:
        assert z.testzip() is None
        rels = {x.get('Id'): x.get('Target') for x in ET.fromstring(z.read('word/_rels/document.xml.rels'))}
        notes = {}
        if v=='13' and lang=='en':
            for n in ET.fromstring(z.read('word/footnotes.xml')):
                if n.get(W+'type'): continue
                notes[n.get(W+'id')] = '\n'.join(projection(p)[0] for p in n.findall(W+'p'))
        first, last = START[v][lang=='he'][::len(START[v][0])-1]
        rows, i = [], -1
        for p in ET.fromstring(z.read('word/document.xml')).find(W+'body'):
            if p.tag==W+'p': i+=1
            if i>=last or p.tag==W+'sectPr': break
            if i<first: continue
            if p.tag==W+'tbl':
                cells = [[['\n'.join(projection(x)[0] for x in c.findall(W+'p')) for c in r.findall(W+'tc')] for r in p.findall(W+'tr')]][0]
                rows.append(dict(p=i,style='table',table=cells,text='\n'.join('\t'.join(r) for r in cells),images=[]))
                continue
            assert p.tag==W+'p'
            for x in p.iter(W+'footnoteReference'):
                x.tag=W+'t'; x.text='\ue000'+x.get(W+'id')+'\ue001'
            raw,marks,links,images=projection(p)
            assert not links
            style=p.find(W+'pPr/'+W+'pStyle')
            calls=[]
            while '\ue000' in raw:
                a,b=raw.split('\ue000',1); k,b=b.split('\ue001',1)
                calls.append(dict(id='lh13-note-'+k,kind='translator',text=notes.pop(k),offset=len(a),afterParagraph=i))
                raw=a+b
            row=dict(p=i,style=style.get(W+'val') if style is not None else 'Normal',text=raw,images=[],calls=calls)
            if images:
                [(rid,title)] = images
                blob=z.read('word/'+rels[rid]); assert blob.startswith(b'\x89PNG') and title
                url=f'/images/lh-study/volume-{v}/{lang}-{i}.png'
                out=ROOT/('public'+url);out.parent.mkdir(parents=True,exist_ok=True);out.write_bytes(blob)
                row['images'].append(dict(url=url,title=title,sha256=sha(blob),width=int.from_bytes(blob[16:20],'big'),height=int.from_bytes(blob[20:24],'big')))
            if raw or images: rows.append(row)
        assert not notes, notes.keys()
        return rows


def group(rows,v,lang):
    groups=defaultdict(list); pending=[]; key='heading'
    for j,r in enumerate(rows):
        t=r['text'];m=MARK.match(t)
        if m:
            key=int(m[1]); assert key not in groups
            groups[key].extend(pending);pending=[]
        elif j and (re.fullmatch(r'\d+|אות [א-ת]+',t) or (v=='12' and r['p'] in ([675,722] if lang=='en' else [495,542]))):
            pending.append(dict(r,item=True,marker=''));continue
        elif j and key=='heading' and not (v=='12' and r['p'] in ([622] if lang=='en' else [442])): key='basis'
        elif v=='13' and r['p']==(580 if lang=='en' else 451): key='notice'
        assert not pending
        prefix=m[0] if m else ''
        for c in r['calls']: c['offset']-=len(prefix);assert c['offset']>=0
        groups[key].append(dict(r,marker=prefix,text=t[len(prefix):]))
    assert not pending
    return groups


def build(folder):
    routes={}
    for v,(en,he,aids) in START.items():
        rows={l:extract(v,l,folder/(v+name+'.docx')) for l,name in [('en','English'),('he','Hebrew')]}
        refs=[]
        for j,stop in enumerate(aids):
            n=str(len(routes)+1); unit=('shabbos-' if v=='12' else 'techumin-')+str(j+1)
            aid=[r for r in rows['en'] if stop<=r['p']<en[j+1]]
            assert sum(len(r['images'])+int('table' in r) for r in aid)==2
            g={l:group([r for r in rows[l] if a<=r['p']<b],v,l) for l,a,b in [('en',en[j],stop),('he',he[j],he[j+1])]}
            assert list(g['en'])==list(g['he']), (n,list(g['en']),list(g['he']))
            segs=[]
            for k in g['en']:
                parts={l:g[l][k] for l in g};notes=[c for r in parts['en'] for c in r['calls']]
                assert [bool(r.get('item')) for r in parts['en']]==[bool(r.get('item')) for r in parts['he']],(n,k)
                ref=k if isinstance(k,int) else None
                if ref: refs.append(k)
                suffix=f'ref-{k}' if ref else f'{unit}-{k}'; idx=f'v{v}-{suffix}'
                h,e=['\n'.join(r['text'] for r in parts[l] if r['text']) for l in ('he','en')];assert h and e
                segs.append(dict(index=idx,canonicalAnchor='lh'+v+'-'+suffix,sourceReference=ref,sourceEdition=f'lh-volume-{v}-published-bilingual',sourceUnit=unit,sourceOwner=idx,sourceRole='matched_source_paragraph' if ref else 'unit_heading' if k=='heading' else 'source_notice' if k=='notice' else 'source_preamble',parts=parts,he=POINTS.sub('',h),he_nikud=h,en=e,sourceQualifications=notes,relatedTeaching=HOME+'/7/#lh12-ref-436' if k=='notice' else None))
            raw=(ROOT/f'public/reader/likutay-halachos/part-3/halacha-{n}.json').read_bytes();old=json.loads(raw)
            legacy=concordance(old,segs);assert any(legacy.values()),n
            assert str(old['part'])=='3' and str(old['torah'])==n
            u=dict(unit=unit,title=segs[0]['en'].replace('\n',' — '),hebrewTitle=segs[0]['he_nikud'],anchor=segs[0]['canonicalAnchor'],aidAnchor='lh'+v+'-aid-'+unit,recordIndices=[s['index'] for s in segs],aid=aid,refs=[s['sourceReference'] for s in segs if s['sourceReference']])
            routes[n]=dict(volume=int(v),url=HOME+'/'+n,title=u['title'],hebrewTitle=u['hebrewTitle'],segments=segs,units=[u],legacySHA256=sha(raw),owner=old['id'],legacyReferences=legacy)
            print(n,u['refs'][0],u['refs'][-1],sum(bool(x) for x in legacy.values()),len(legacy),len(segs),sum(len(s['sourceQualifications']) for s in segs))
        assert refs==list(range(100,553 if v=='12' else 379))
    out=ROOT/'src/data/lh1213-reader.json';out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(dict(pins=PINS,routes=routes),ensure_ascii=False,indent=1)+'\n');print(sha(out.read_bytes()))

if __name__=='__main__':
    if not __debug__: raise RuntimeError('Run with assertions enabled')
    build(Path(sys.argv[1]))
