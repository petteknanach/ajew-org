"""Search the V6–7 teaching layer, with exact UTF-16 snippet/anchor offsets."""
import re

NIKUD = re.compile(r'[\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7]')


def project(data, route):
    match = re.fullmatch(r'/reader/likutay-halachos/2/([1-9][0-9]?)', route)
    n = int(match[1]) if match else 0
    if not 1 <= n <= 18:
        return None
    v = 6 if n <= 8 else 7
    pub = data.get('sourcePublication') or {}
    # Bounded older base fixtures may contain the unconverted carrier.
    if pub.get('edition') != f'lh-volume-{v}-finished-bilingual':
        if pub.get('volume') in {6, 7}:
            raise ValueError(f'{route}: mismatched finished source edition')
        return None
    assert pub['volume'] == v and data['readerTransportVersion'] == 2
    fragments = [[], []]
    end = [0, 0]
    locations = []
    for row in data['segments']:
        assert row['sourceEdition'] == pub['edition']
        he = NIKUD.sub('', row['he_nikud'])
        entry = [row['index'], row['sourceReference'] or 0]
        for i, text in enumerate((he, row['en'])):
            text = ' '.join(text.split())
            if text and fragments[i]:
                end[i] += 1
            start = end[i]
            if text:
                fragments[i].append(text)
                end[i] += len(text.encode('utf-16-le')) // 2
            entry.extend((start, end[i]))
        locations.append(entry)
    he, en = (' '.join(parts) for parts in fragments)
    return he, en, locations
