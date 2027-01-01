#!/usr/bin/env python3
"""Exercise the independent search audit with hand-authored routed artifacts."""
import gzip
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


class SearchCoverageTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        scripts = self.root / 'scripts'
        scripts.mkdir()
        for name in ('audit-reader-search-coverage.py', 'reader_search_routes.py', 'reader_segment_order.py', 'lh89_edition.py', 'lh10_edition.py', 'lh11_edition.py', 'lh1213_edition.py', 'lh18_search.py', 'lh20_search.py'):
            shutil.copyfile(Path(__file__).with_name(name), scripts / name)
        self.shard = 'public/reader-search'
        self.source = 'public/reader/fixture/topic-1.json'
        self.joy = '/reader/fixture/1/1'
        self.other = '/reader/fixture/1/2'
        self.segments = [
            {'index': 1, 'sourcePart': 1, 'sourceNumber': 1, 'he': 'ראשון', 'en': 'first'},
            {'index': 2, 'sourcePart': 2, 'sourceNumber': 1, 'he': 'אחרון', 'en': 'last'},
            {'index': 3, 'sourcePart': 1, 'sourceNumber': 2, 'he': 'אמצע', 'en': 'middle'},
        ]
        self.document = {'segmentOrder': 'source', 'totalParagraphs': 3, 'segments': self.segments}
        self.write(self.source, self.document)
        # Legacy routes use array order, even when printed positions differ.
        self.write('public/reader/fixture/topic-2.json', {'segments': self.segments})
        self.write(f'{self.shard}/meta.json', {'items': [{'p': route, 'c': 'fixture'} for route in (self.joy, self.other)]})
        self.he, self.en = 'ראשון אמצע אחרון', 'first middle last'
        self.light('he', self.he)
        self.light('en', self.en)
        self.doc(0, self.he, self.en)
        self.doc(1, 'ראשון אחרון אמצע', 'first last middle')
        for term in ('ראשון', 'אמצע', 'אחרון', 'first', 'middle', 'last'):
            path = f'{self.shard}/shards/{term[0]}.json'
            old = (self.root / path)
            postings = json.loads(old.read_text()) if old.exists() else {}
            self.write(path, {**postings, term: [0, 1]})

    def write(self, relative, data):
        path = self.root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')

    def light(self, language, text):
        path = self.root / 'public/data' / f'light-search-index-{language}.json.gz'
        path.parent.mkdir(exist_ok=True)
        legacy = {'he': 'ראשון אחרון אמצע', 'en': 'first last middle'}
        with gzip.open(path, 'wt', encoding='utf-8') as stream:
            json.dump([{'l': self.joy, 'b': 'fixture', 'x': text},
                       {'l': self.other, 'b': 'fixture', 'x': legacy[language]}], stream)

    def doc(self, index, he, en):
        self.write(f'{self.shard}/docs/{index}.json', {'he': he, 'en': en, 'n': f'{he} {en}'})

    def run_audit(self, exit_code=1, invalid=None) -> dict:
        report = self.root / 'audit.json'
        result = subprocess.run([sys.executable, 'scripts/audit-reader-search-coverage.py', '--output', str(report)],
                                cwd=self.root, capture_output=True, text=True, check=False)
        self.assertEqual(result.returncode, exit_code, result.stdout + result.stderr)
        if invalid is not None:
            self.assertIn(invalid, result.stderr)
            self.assertIn(self.source, result.stderr)
            return {}
        data = json.loads(report.read_text())
        self.assertEqual(data['summary']['fullReaderSearchPass'], exit_code == 0)
        self.assertEqual(data['summary']['canonicalDocuments'], 2)
        return data

    def test_declared_order_and_unaffected_array_order(self):
        self.run_audit(0)

    def test_storage_order_is_not_equivalent_to_printed_order(self):
        self.light('he', 'ראשון אחרון אמצע')
        self.light('en', 'first last middle')
        self.doc(0, 'ראשון אחרון אמצע', 'first last middle')
        for side in self.run_audit()['details'].values():
            self.assertEqual(set(side), {self.joy + '#he', self.joy + '#en'})
            for mismatch in side.values():
                self.assertEqual((mismatch['missingTokenCount'], mismatch['extraTokenCount']), (0, 0))

    def test_wrong_source_positions_are_detected_against_existing_artifacts(self):
        a, b, c = self.segments
        self.write(self.source, {**self.document, 'segments': [a, {**b, 'sourcePart': 1, 'sourceNumber': 2},
                                                             {**c, 'sourcePart': 2, 'sourceNumber': 1}]})
        for side in self.run_audit()['details'].values():
            self.assertEqual(set(side), {self.joy + '#he', self.joy + '#en'})

    def test_missing_extra_duplicate_text_and_missing_posting(self):
        self.light('he', 'ראשון אחרון')
        self.light('en', 'first middle middle last')
        self.doc(0, 'ראשון אמצע אחרון עוד', 'first unknown last')
        self.write(f'{self.shard}/shards/f.json', {'first': [1]})
        report = self.run_audit()
        for side, lang, counts in (('light', 'he', (1, 0)), ('light', 'en', (0, 1)),
                                   ('shard', 'he', (0, 1)), ('shard', 'en', (1, 1))):
            mismatch = report['details'][side + 'TextMismatches'][self.joy + '#' + lang]
            self.assertEqual((mismatch['missingTokenCount'], mismatch['extraTokenCount']), counts)
        self.assertIn({'id': 0, 'route': self.joy, 'term': 'first'},
                      report['books']['fixture']['shardPostingExamples'])

    def test_malformed_opted_in_roster_hard_fails(self):
        a, b, c = self.segments
        for segments, diagnostic in (
            (None, 'segment count'), ([a, b], 'segment count'), ([a, b, c, c], 'segment count'),
            ([a, b, {**c, 'index': None}], 'storage ID'), ([a, b, {**c, 'index': 4}], 'storage ID'),
            ([a, b, {**c, 'index': 2}], 'storage ID'), ([a, b, {**c, 'index': True}], 'storage ID'),
            ([a, b, {**c, 'sourceNumber': 1}], 'printed position'),
            ([a, b, {**c, 'sourcePart': None}], 'printed position'),
        ):
            with self.subTest(segments=segments):
                self.write(self.source, {**self.document, 'segments': segments})
                self.run_audit(invalid=diagnostic)


if __name__ == '__main__':
    unittest.main()
