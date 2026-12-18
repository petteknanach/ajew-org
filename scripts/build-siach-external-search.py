#!/usr/bin/env python3
"""Build the external Siach Sarfei Kodesh vols. 7-8 search index.

The volumes are hosted by Breslev.info. This script extracts each numbered
paragraph (marker like 'ז-כה') from the public PDFs and writes the static
browser index consumed by src/lib/siach-external-search.mjs. Results show a
short local preview and link to the original PDF; the seforim are not added
to the local Reader or reader-search corpus.

Usage:
  python3 scripts/build-siach-external-search.py --pdf-dir /path/to/pdfs
  (missing vol7.pdf / vol8.pdf are downloaded from Breslev.info)
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import unicodedata
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'public/search-external/siach-sarfei-kodesh-7-8.json'
CTRL = re.compile(r'[\u202a-\u202e\u2066-\u2069\ue800-\ue80f]')
NIKUD = re.compile(r'[\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7]')
HEB_LETTER = re.compile(r'[\u05D0-\u05EA]')
GEM = {'א': 1, 'ב': 2, 'ג': 3, 'ד': 4, 'ה': 5, 'ו': 6, 'ז': 7, 'ח': 8, 'ט': 9,
       'י': 10, 'כ': 20, 'ך': 20, 'ל': 30, 'מ': 40, 'ם': 40, 'נ': 50, 'ן': 50,
       'ס': 60, 'ע': 70, 'פ': 80, 'ף': 80, 'צ': 90, 'ץ': 90, 'ק': 100,
       'ר': 200, 'ש': 300, 'ת': 400}
LEAD_PUNCT = re.compile(r'^([,.;:!?\'"]+)(.+)$')

SOURCES = {
    7: ('ז', 'https://www.breslev.info/shishak/'
        '%D7%A9%D7%99%D7%97%20%D7%A9%D7%A8%D7%A4%D7%99%20%D7%A7%D7%95%D7%93%D7%A9%20'
        '%D7%91%D7%A8%D7%A1%D7%9C%D7%91%20-%20%D7%96%20%20%28%D7%A6%D7%99%D7%9C'
        '%D7%95%D7%9D%20%D7%9E%D7%94%D7%93%D7%95%D7%A8%D7%AA%20%D7%94%D7%93%D7%A4'
        '%D7%95%D7%A1%29.pdf'),
    8: ('ח', 'https://www.breslev.info/shishak/'
        '%D7%A9%D7%99%D7%97%20%D7%A9%D7%A8%D7%A4%D7%99%20%D7%A7%D7%95%D7%93%D7%A9%20'
        '%D7%91%D7%A8%D7%A1%D7%9C%D7%91%20-%20%D7%97%20%20%28%D7%A6%D7%99%D7%9C'
        '%D7%95%D7%9D%20%D7%9E%D7%94%D7%93%D7%95%D7%A8%D7%AA%20%D7%94%D7%93%D7%A4'
        '%D7%95%D7%A1%29.pdf'),
}


def gematria(text: str):
    text = NIKUD.sub('', text)
    return sum(GEM[c] for c in text) if text and all(c in GEM for c in text) else None


def clean_token(tok: str) -> str:
    tok = NIKUD.sub('', tok).replace('\u05BE', '-')
    match = LEAD_PUNCT.match(tok)
    if match:
        tok = match.group(2) + match.group(1)
    return tok


def line_text(raw: str) -> str:
    line = unicodedata.normalize('NFKC', CTRL.sub('', raw)).strip()
    if not line:
        return ''
    toks = [clean_token(t) for t in line.split()[::-1] if NIKUD.sub('', t).strip()]
    return ' '.join(t for t in toks if t).strip()


def marker_number(raw: str, vol_letter: str, last: int = 0):
    line = CTRL.sub('', raw).strip()
    if not line:
        return None
    toks = line.split()
    if len(toks) > 8:
        return None
    for cand in (' '.join(toks[::-1]), ' '.join(toks)):
        for pat in (rf'(?:^|\s){vol_letter}\s*[–\-]\s*([א-ת]{{1,4}})(?=\s|$)',
                    rf'(?:^|\s)([א-ת]{{1,4}})\s*[–\-]\s*{vol_letter}(?=\s|$)'):
            match = re.search(pat, cand)
            if match:
                number = gematria(match.group(1))
                if number:
                    return number, NIKUD.sub('', match.group(1))
    # Some markers lost the volume letter at a line/page break ("נז –").
    if len(toks) <= 3:
        nums = [gematria(tok) for tok in toks if tok not in ('–', '-')]
        nums = [n for n in nums if n]
        if len(nums) == 1 and last < nums[0] <= last + 10:
            match = re.search(r'([א-ת]{1,4})', line)
            if match:
                return nums[0], NIKUD.sub('', match.group(1))
    return None


def scrape(pdf: Path, vol: int) -> list[dict[str, Any]]:
    letter, url = SOURCES[vol]
    out = subprocess.run(['pdftotext', '-raw', str(pdf), '-'], capture_output=True, text=True, check=True).stdout
    docs: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    last_num = 0
    for page_no, page in enumerate(out.split('\f'), 1):
        for raw in page.splitlines():
            if not raw.strip():
                continue
            mark = marker_number(raw, letter, last_num)
            if mark and mark[0] == last_num + 1:
                num, heb = mark
                if current:
                    docs.append(current)
                current = {'vol': vol, 'num': num, 'hebNum': heb, 'pdfPage': page_no,
                           'url': f'{url}#page={page_no}', 'lines': []}
                last_num = num
                continue
            if current is None:
                continue
            txt = line_text(raw)
            if not HEB_LETTER.search(txt):
                continue
            current['lines'].append(txt)
    if current:
        docs.append(current)
    for doc in docs:
        he = ' '.join(doc.pop('lines')).strip()
        he = re.sub(r'\s+([,.;:!?])', r'\1', he)
        doc['text'] = re.sub(r'\s{2,}', ' ', he).strip()
        doc['marker'] = f"{letter}-{doc['hebNum']}"
        doc['title'] = f"Siach Sarfei Kodesh — Volume {vol}, {doc['num']}"
        doc['hebrewTitle'] = f"שיח שרפי קודש — כרך {letter}, {doc['hebNum']}"
    return docs


def ensure_pdf(directory: Path, vol: int) -> Path:
    path = directory / f'vol{vol}.pdf'
    if not path.exists():
        directory.mkdir(parents=True, exist_ok=True)
        print(f'downloading volume {vol}...', file=sys.stderr)
        urllib.request.urlretrieve(SOURCES[vol][1], path)
    return path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--pdf-dir', type=Path, default=Path.home() / '.hermes/cache/ssk78-pdfs')
    parser.add_argument('--output', type=Path, default=OUTPUT)
    args = parser.parse_args()

    records: list[dict] = []
    volumes = []
    for vol in (7, 8):
        docs = scrape(ensure_pdf(args.pdf_dir, vol), vol)
        nums = [doc['num'] for doc in docs]
        missing = sorted(set(range(1, max(nums) + 1)) - set(nums))
        if missing:
            raise SystemExit(f'volume {vol}: missing paragraph numbers {missing[:20]}')
        print(f'volume {vol}: {len(docs)} paragraphs, {max(doc["pdfPage"] for doc in docs)} pages', file=sys.stderr)
        volumes.append({'volume': vol, 'paragraphs': len(docs),
                        'pages': max(doc['pdfPage'] for doc in docs),
                        'pdfUrl': SOURCES[vol][1]})
        records.extend(docs)

    docs = [{
        'v': doc['vol'], 'n': doc['num'], 'm': doc['marker'], 'pg': doc['pdfPage'],
        'u': doc['url'], 't': doc['title'], 'h': doc['hebrewTitle'], 'x': doc['text'],
    } for doc in sorted(records, key=lambda doc: (doc['vol'], doc['num']))]
    artifact = {
        'version': 1,
        'generatedAt': '2026-12-18',
        'book': 'siach-sarfei-kodesh',
        'source': 'Breslev.info PDFs — Siach Sarfei Kodesh volumes 7–8',
        'volumes': volumes,
        'docs': docs,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(artifact, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'wrote {args.output}: {len(docs)} docs, {args.output.stat().st_size} bytes', file=sys.stderr)


if __name__ == '__main__':
    main()
