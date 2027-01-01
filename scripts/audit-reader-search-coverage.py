#!/usr/bin/env python3
"""Audit canonical Reader JSON against every generated search representation.

The audit is deliberately independent of the builders' extraction helper: it
reads semantic Hebrew/English fields from canonical routed Reader JSON, then
compares normalized full text, generated documents, and every term posting.
It writes a deterministic machine-readable report with per-book omissions.
"""
from __future__ import annotations

import argparse
import gzip
import json
import re
import sqlite3
import tempfile
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

from reader_search_routes import discover_routed_sources
from reader_segment_order import in_reading_order
from lh18_search import PROJECTION as LH18_PROJECTION, load_documents as load_lh18_documents, wanted as lh18_wanted
from lh20_search import (PROJECTION as LH20_PROJECTION, checked_light_catalogs as lh20_checked_light_catalogs,
                         load_documents as load_lh20_documents, scoped as lh20_scoped)

ROOT = Path(__file__).resolve().parents[1]
READER = ROOT / "public" / "reader"
DATA = ROOT / "public" / "data"
SEARCH = ROOT / "public" / "reader-search"
NIKUD_RE = re.compile(r"[\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7]")
COMBINING_RE = re.compile(r"[\u0300-\u036f]")
# Maqaf, paseq, sof pasuq, nun-hafukha are word boundaries, never nikud:
# they map to spaces exactly like the shard builder's normalize() does.
HEBREW_BOUNDARY_RE = re.compile(r"[־׀׃׆]")
PUNCT_RE = re.compile(r"[^\w\s\u0590-\u05ff]+", re.UNICODE)
SPACE_RE = re.compile(r"\s+")
HE_KEYS = ("verse", "verseText", "commentary_he", "text_he", "hebrew", "hebrew_text")
EN_KEYS = ("commentary_en", "text_en", "english", "translation")
LAYER_KEYS = ("beginner", "intermediate", "scholarly")


def normalize(value: str) -> str:
    value = unicodedata.normalize("NFD", str(value or "").lower())
    value = NIKUD_RE.sub("", value)
    value = COMBINING_RE.sub("", value)
    value = HEBREW_BOUNDARY_RE.sub(" ", value)
    value = value.replace("״", "").replace("׳", "").replace('"', "").replace("'", "")
    return SPACE_RE.sub(" ", PUNCT_RE.sub(" ", value)).strip()


def add(parts: list[str], value, hebrew: bool = False) -> None:
    if isinstance(value, str) and value.strip():
        parts.append(NIKUD_RE.sub("", value.strip()) if hebrew else value.strip())


def extract_level(level: dict, he: list[str], en: list[str]) -> None:
    # he/he_nikud are alternate renderings, never two independent passages.
    add(he, level.get("he_nikud") or level.get("he"), True)
    for key in HE_KEYS:
        add(he, level.get(key), True)
    add(en, level.get("en"))
    for key in EN_KEYS:
        add(en, level.get(key))
    commentary = level.get("commentary")
    if isinstance(commentary, dict):
        add(he, commentary.get("he_nikud") or commentary.get("he"), True)
        add(en, commentary.get("en"))


def canonical_segments(data: dict, source: Path) -> list:
    segments = data.get("segments")
    if data.get("segmentOrder") != "source":
        return segments or []

    # Printed order is a projection of the complete stable storage roster.
    total = data.get("totalParagraphs")
    if (not isinstance(segments, list) or type(total) is not int
            or total < 1 or len(segments) != total):
        raise ValueError(f"{source}: source-ordered segment count does not match totalParagraphs")
    ids = set()
    positions = set()
    for segment in segments:
        index = segment.get("index") if isinstance(segment, dict) else None
        if type(index) is not int or not 1 <= index <= total or index in ids:
            raise ValueError(f"{source}: missing, extra, or duplicate storage ID: {index!r}")
        ids.add(index)
        position = (segment.get("sourcePart"), segment.get("sourceNumber"))
        if any(type(value) is not int or value < 1 for value in position) or position in positions:
            raise ValueError(f"{source}: invalid or duplicate printed position: {position!r}")
        positions.add(position)
    return in_reading_order(segments, data)


def canonical_text(data: dict, source: Path) -> tuple[str, str]:
    if source.parent.name == "chayey-moharan" and source.stem == "hashmata-162":
        return str(data.get("hashmata_he") or "").strip(), "\n".join(
            value.strip() for value in (str(data.get("hashmata_en") or ""), str(data.get("note") or "")) if value.strip()
        )
    he: list[str] = []
    en: list[str] = []
    for segment in canonical_segments(data, source):
        if not isinstance(segment, dict):
            continue
        extract_level(segment, he, en)
        layers = segment.get("layers")
        if isinstance(layers, dict):
            for key in LAYER_KEYS:
                if isinstance(layers.get(key), dict):
                    extract_level(layers[key], he, en)
        for key in LAYER_KEYS:
            layer = segment.get(key)
            if isinstance(layer, dict):
                extract_level(layer, he, en)
            elif isinstance(layer, str):
                add(en, layer)
    return "\n\n".join(he), "\n\n".join(en)


def canonical_sources() -> list:
    files = []
    for source in READER.rglob("*.json"):
        # Super Reader overlays are synchronized derivative panes, not books or
        # standalone Reader routes. Ordinary canonical books are depth <= 3.
        if "super" in source.relative_to(READER).parts[:1] or source.name == "index.json":
            continue
        try:
            data = json.loads(source.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        if isinstance(data, dict) and (isinstance(data.get("segments"), list)
                                      or data.get("segmentOrder") == "source"
                                      or source.name == "hashmata-162.json"):
            files.append(source)
    return discover_routed_sources(files, READER)


def mismatch_record(expected: str, actual: str) -> dict:
    expected_tokens = expected.split()
    actual_tokens = actual.split()
    missing = Counter(expected_tokens) - Counter(actual_tokens)
    extra = Counter(actual_tokens) - Counter(expected_tokens)
    return {
        "expectedChars": len(expected),
        "actualChars": len(actual),
        "missingTokenCount": sum(missing.values()),
        "extraTokenCount": sum(extra.values()),
        "missingTokenExamples": sorted(missing)[:20],
        "extraTokenExamples": sorted(extra)[:20],
    }


def load_gzip(name: str) -> list[dict]:
    with gzip.open(DATA / name, "rt", encoding="utf-8") as handle:
        return json.load(handle)


def audit(output: Path) -> dict:
    from lh1213_edition import PROJECTION as LH1213_PROJECTION, search_documents as load_lh1213_documents
    from lh11_edition import PROJECTION as LH11_PROJECTION, search_documents as load_lh11_documents
    from lh10_edition import PROJECTION as LH10_PROJECTION, search_documents as load_lh10_documents
    from lh89_edition import PROJECTION as LH89_PROJECTION, search_documents as load_lh89_documents, checked_light_catalogs as check_lh89
    canonical = {}
    source_for_route = {}
    routed_sources = canonical_sources()
    lh18 = load_lh18_documents(ROOT) if lh18_wanted(ROOT, (r.route for r in routed_sources)) else {}
    lh20 = load_lh20_documents(ROOT, routed_sources)
    lh1213 = load_lh1213_documents(ROOT, routed_sources)
    lh11 = load_lh11_documents(ROOT, routed_sources)
    lh10 = load_lh10_documents(ROOT, routed_sources)
    lh89 = load_lh89_documents(ROOT, routed_sources)
    for routed in routed_sources:
        source = routed.source.relative_to(ROOT)
        if routed.route in lh18:
            # Check text independently against semantic fields on the exact
            # Reader projection, not against the builders' flattened buffers.
            data = {"segments": lh18[routed.route].segments}
            if not routed.route.endswith('/81'):
                source = LH18_PROJECTION
        elif routed.route in lh20:
            data = {"segments": lh20[routed.route].segments}
            source = LH20_PROJECTION
        elif routed.route in lh1213:
            data = {"segments": lh1213[routed.route].segments}
            source = LH1213_PROJECTION
        elif routed.route in lh11:
            data = {"segments": lh11[routed.route].segments}
            source = LH11_PROJECTION
        elif routed.route in lh89:
            data = {"segments": lh89[routed.route].segments}
            source = LH89_PROJECTION
        elif routed.route in lh10:
            data = {"segments": lh10[routed.route].segments}
            source = LH10_PROJECTION
        else:
            data = json.loads(routed.source.read_text(encoding="utf-8"))
        he, en = canonical_text(data, routed.source)
        if not he and not en:
            continue
        canonical[routed.route] = {
            "book": routed.source.relative_to(READER).parts[0],
            "he": normalize(he),
            "en": normalize(en),
        }
        source_for_route[routed.route] = str(source)

    for route, doc in lh20.items():
        if doc.source_path is None:
            he, en = canonical_text({'segments': doc.segments}, ROOT / LH20_PROJECTION)
            canonical[route] = {'book': 'likutay-halachos', 'he': normalize(he), 'en': normalize(en)}
            source_for_route[route] = str(LH20_PROJECTION)

    he_catalog = load_gzip("light-search-index-he.json.gz")
    en_catalog = load_gzip("light-search-index-en.json.gz")
    lh20_checked_light_catalogs(ROOT, he_catalog, en_catalog, lh20)
    check_lh89(ROOT, he_catalog, en_catalog)
    light_he = {doc.get("l"): doc for doc in he_catalog if doc.get("l")}
    light_en = {doc.get("l"): doc for doc in en_catalog if doc.get("l")}
    del he_catalog, en_catalog
    meta = json.loads((SEARCH / "meta.json").read_text(encoding="utf-8"))
    scoped_items = lh20_scoped(meta.get("items") or [], lh20, 'p')
    if (len(scoped_items) != len(lh20) or {item.get('p') for item in scoped_items} != lh20.keys()
            or any(item != lh20[item['p']].shard_item() for item in scoped_items)):
        raise ValueError('Volume 20 missing, duplicate, foreign or stale shard metadata')
    shard_ids = {item.get("p"): item_id for item_id, item in enumerate(meta.get("items") or []) if item.get("p")}

    per_book = defaultdict(lambda: {
        "canonicalDocuments": 0,
        "canonicalHebrewChars": 0,
        "canonicalEnglishChars": 0,
        "lightMissingRoutes": [],
        "lightHebrewMismatches": [],
        "lightEnglishMismatches": [],
        "shardMissingRoutes": [],
        "shardHebrewMismatches": [],
        "shardEnglishMismatches": [],
        "shardPostingMissingCount": 0,
        "shardPostingExtraCount": 0,
        "shardPostingExamples": [],
    })
    details = {"lightTextMismatches": {}, "shardTextMismatches": {}}

    with tempfile.TemporaryDirectory(prefix="reader-search-audit-") as tmp:
        db = sqlite3.connect(Path(tmp) / "postings.sqlite")
        db.execute("PRAGMA journal_mode=OFF")
        db.execute("PRAGMA synchronous=OFF")
        db.execute("CREATE TABLE expected (prefix TEXT, term TEXT, id INTEGER, book TEXT, route TEXT, PRIMARY KEY(prefix,term,id)) WITHOUT ROWID")
        rows = []
        for route, expected in canonical.items():
            book = expected["book"]
            stats = per_book[book]
            stats["canonicalDocuments"] += 1
            stats["canonicalHebrewChars"] += len(expected["he"])
            stats["canonicalEnglishChars"] += len(expected["en"])
            hd, ed = light_he.get(route), light_en.get(route)
            if hd is None or ed is None:
                stats["lightMissingRoutes"].append(route)
            else:
                actual_he, actual_en = normalize(hd.get("x", "")), normalize(ed.get("x", ""))
                if actual_he != expected["he"]:
                    stats["lightHebrewMismatches"].append(route)
                    details["lightTextMismatches"][route + "#he"] = mismatch_record(expected["he"], actual_he)
                if actual_en != expected["en"]:
                    stats["lightEnglishMismatches"].append(route)
                    details["lightTextMismatches"][route + "#en"] = mismatch_record(expected["en"], actual_en)

            item_id = shard_ids.get(route)
            if item_id is None or not (SEARCH / "docs" / f"{item_id}.json").exists():
                stats["shardMissingRoutes"].append(route)
            else:
                doc = json.loads((SEARCH / "docs" / f"{item_id}.json").read_text(encoding="utf-8"))
                if route in lh20:
                    bound = lh20[route]
                    identity = dict(bound.shard_item(), id=item_id, m=bound.locations, he=bound.he, en=bound.en)
                    if any(json.dumps(doc.get(k)) != json.dumps(v) for k, v in identity.items()):
                        raise ValueError(f'Volume 20 stale shard document: {route}')
                actual_he, actual_en = normalize(doc.get("he", "")), normalize(doc.get("en", ""))
                if actual_he != expected["he"]:
                    stats["shardHebrewMismatches"].append(route)
                    details["shardTextMismatches"][route + "#he"] = mismatch_record(expected["he"], actual_he)
                if actual_en != expected["en"]:
                    stats["shardEnglishMismatches"].append(route)
                    details["shardTextMismatches"][route + "#en"] = mismatch_record(expected["en"], actual_en)
                # The searchable document includes metadata plus both full bodies.
                normalized_doc = normalize(doc.get("n", ""))
                for term in set(normalized_doc.split()):
                    if len(term) > 1 or re.search(r"[\u05d0-\u05ea]", term):
                        rows.append((term[:1] or "_", term, item_id, book, route))
                if len(rows) >= 100_000:
                    db.executemany("INSERT OR IGNORE INTO expected VALUES (?,?,?,?,?)", rows)
                    rows.clear()

        if rows:
            db.executemany("INSERT OR IGNORE INTO expected VALUES (?,?,?,?,?)", rows)
        db.commit()

        db.execute("CREATE TABLE actual (prefix TEXT, term TEXT, id INTEGER, PRIMARY KEY(prefix,term,id)) WITHOUT ROWID")
        for shard_path in sorted((SEARCH / "shards").glob("*.json")):
            prefix = shard_path.stem
            shard = json.loads(shard_path.read_text(encoding="utf-8"))
            batch = [(prefix, term, item_id) for term, ids in shard.items() for item_id in ids]
            db.executemany("INSERT OR IGNORE INTO actual VALUES (?,?,?)", batch)
        db.commit()

        missing_rows = db.execute("SELECT e.book,e.route,e.term,e.id FROM expected e LEFT JOIN actual a USING(prefix,term,id) WHERE a.id IS NULL").fetchall()
        extra_rows = db.execute("SELECT a.term,a.id FROM actual a LEFT JOIN expected e USING(prefix,term,id) WHERE e.id IS NULL LIMIT 200").fetchall()
        extra_count = db.execute("SELECT count(*) FROM actual a LEFT JOIN expected e USING(prefix,term,id) WHERE e.id IS NULL").fetchone()[0]
        for book, route, term, item_id in missing_rows:
            stats = per_book[book]
            stats["shardPostingMissingCount"] += 1
            if len(stats["shardPostingExamples"]) < 20:
                stats["shardPostingExamples"].append({"route": route, "term": term, "id": item_id})
        # Extras can be metadata terms; they are still recorded but not failures.
        id_to_book = {item_id: item.get("c", "") for item_id, item in enumerate(meta.get("items") or [])}
        extra_counts = Counter(id_to_book.get(item_id, "") for _, item_id in extra_rows)
        for book, count in extra_counts.items():
            per_book[book]["shardPostingExtraCount"] += count

    for stats in per_book.values():
        for key, value in stats.items():
            if isinstance(value, list) and value and isinstance(value[0], str):
                value.sort()

    summary = {
        "canonicalDocuments": len(canonical),
        "canonicalBooks": len(per_book),
        "lightDocuments": len(light_he),
        "lightBooks": len({doc.get("b") for doc in light_he.values()}),
        "shardDocuments": len(shard_ids),
        "shardBooks": len({item.get("c") for item in meta.get("items") or []}),
        "lightMissingDocuments": sum(len(x["lightMissingRoutes"]) for x in per_book.values()),
        "lightHebrewMismatches": sum(len(x["lightHebrewMismatches"]) for x in per_book.values()),
        "lightEnglishMismatches": sum(len(x["lightEnglishMismatches"]) for x in per_book.values()),
        "shardMissingDocuments": sum(len(x["shardMissingRoutes"]) for x in per_book.values()),
        "shardHebrewMismatches": sum(len(x["shardHebrewMismatches"]) for x in per_book.values()),
        "shardEnglishMismatches": sum(len(x["shardEnglishMismatches"]) for x in per_book.values()),
        "shardMissingPostings": len(missing_rows),
        "shardExtraPostings": extra_count,
    }
    summary["fullReaderSearchPass"] = all(summary[key] == 0 for key in (
        "lightMissingDocuments", "lightHebrewMismatches", "lightEnglishMismatches",
        "shardMissingDocuments", "shardHebrewMismatches", "shardEnglishMismatches", "shardMissingPostings",
    ))
    report = {
        "schemaVersion": 1,
        "scope": "canonical routed public/reader JSON; Super Reader derivative overlays excluded; retired search-index-v2 representation no longer audited (dropped from repo and build chain)",
        "normalization": "NFD lowercase; remove Hebrew/Latin combining marks, quote marks, punctuation; map maqaf/paseq/sof pasuq/nun-hafukha to word-boundary spaces; collapse whitespace",
        "summary": summary,
        "books": dict(sorted(per_book.items())),
        "details": details,
        "canonicalSourceByRoute": dict(sorted(source_for_route.items())),
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return report


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=ROOT / "analysis" / "search-coverage-audit.json")
    args = parser.parse_args()
    report = audit(args.output)
    print(json.dumps(report["summary"], ensure_ascii=False, indent=2))
    print(f"Report: {args.output}")
    return 0 if report["summary"]["fullReaderSearchPass"] else 1


if __name__ == "__main__":
    raise SystemExit(main())