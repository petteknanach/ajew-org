#!/usr/bin/env python3
"""Build crawlable plain-text/markdown/html/raw JSON views for every reader teaching.

Outputs under public/reader-plain/ so static hosts can serve AI/research-friendly text
without relying on the JavaScript reader UI.
"""
from __future__ import annotations

import html
import json
import re
import shutil
import sys
from pathlib import Path
from typing import Any
# Resolve sibling exporters by this file, including spec_from_file_location callers.
import importlib.util
import subprocess
import os

def _load_sibling(name):
    p = Path(__file__).resolve().parent / (name + ".py")
    spec = importlib.util.spec_from_file_location(name, p)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

_chayay = _load_sibling("reviewed_chayay_exports")
is_reviewed_source, write_plain = _chayay.is_reviewed_source, _chayay.write_plain
_alim = _load_sibling("reviewed_alim_exports")
is_alim_source, alim_write_plain = _alim.is_reviewed_source, _alim.write_plain
_wrapup = _load_sibling("reviewed_wrapup_exports")
is_wrapup_source, wrapup_write_plain, is_wrapup_archive = _wrapup.is_reviewed_source, _wrapup.write_plain, _wrapup.is_archival_source
_aitzoas = _load_sibling("qualified_aitzoas362_exports")
AITZOAS_BOOK, is_aitzoas_archive, is_aitzoas_source = _aitzoas.BOOK, _aitzoas.is_archive, _aitzoas.is_source
load_aitzoas_edition, aitzoas_checked_section, aitzoas_section_exports = _aitzoas.load_edition, _aitzoas.checked_section, _aitzoas.section_exports
_navigation = _load_sibling("reader_plain_navigation")
_lh_publication = _load_sibling("lh_publication_exports")
_ownership = _load_sibling("reader_plain_ownership")
_repairs = _load_sibling("reader_export_repairs")
_segment_order = _load_sibling("reader_segment_order")

ROOT = Path(__file__).resolve().parents[1]
READER_DIR = ROOT / "public" / "reader"
OUT_DIR = ROOT / "public" / "reader-plain"

SKIP_DIRS = {"blog-commentary", "parsha-packets", "suno-songs", "super"}
HE_KEYS = ("he", "he_nikud", "commentary_he", "verse", "text")
EN_KEYS = ("en", "commentary_en", "translation", "english")


def is_sichos221230_archive(path: Path, reader_dir: Path) -> bool:
    """Retained historical witnesses are not ordinary teaching inputs."""
    return path.relative_to(reader_dir).parts[:2] == ("reviewed", "sichos-221230-sources")


def is_sichos231240_archive(path: Path, reader_dir: Path) -> bool:
    """Preserved original/comparison witnesses are not ordinary teaching inputs."""
    return path.relative_to(reader_dir).parts[:2] == ("reviewed", "sichos-231240-sources")


def is_sichos241250_archive(path: Path, reader_dir: Path) -> bool:
    """Preserved original/comparison witnesses are not ordinary teaching inputs."""
    return path.relative_to(reader_dir).parts[:2] == ("reviewed", "sichos-241250-sources")


def is_sichos251260_archive(path: Path, reader_dir: Path) -> bool:
    """Preserved original/comparison witnesses are not ordinary teaching inputs."""
    return path.relative_to(reader_dir).parts[:2] == ("reviewed", "sichos-251260-sources")


def is_sichos261270_archive(path: Path, reader_dir: Path) -> bool:
    """Preserved original/comparison witnesses are not ordinary teaching inputs."""
    return path.relative_to(reader_dir).parts[:2] == ("reviewed", "sichos-261270-sources")




def is_sichos301308_archive(path: Path, reader_dir: Path) -> bool:
    """Exclude only this edition's independently conserved original-source archive."""
    return path.relative_to(reader_dir).parts[:2] == ("reviewed", "sichos-301308-sources")


def write_yimai_hatlaos(root: Path, out_dir: Path) -> dict[str, Any]:
    program = """import {pathToFileURL} from 'node:url';
const root=process.argv[1];
const {loadEdition,plainExport}=await import(pathToFileURL(root+'/src/lib/qualified-yimai-hatlaos.mjs'));
const d=await loadEdition(root);
console.log(JSON.stringify({title:d.title,files:Object.fromEntries(['txt','md','json','html'].map(f=>['index.'+f,plainExport(d,f)]))}));"""
    result = subprocess.run(["node", "--max-old-space-size=512", "--input-type=module", "-e", program, str(root)], capture_output=True, check=True, timeout=600, env={"PATH":os.environ.get("PATH", "/usr/bin:/bin"),"LANG":"C.UTF-8","TZ":"UTC"})
    payload = json.loads(result.stdout)
    out = out_dir / "yemei-hatlaos" / "reviewed" / "yimai-hatlaos"
    out.mkdir(parents=True, exist_ok=True)
    for name, text in payload["files"].items():
        (out / name).write_bytes(text.encode("utf-8"))
    return {"bookId":"yemei-hatlaos", "part":"reviewed", "torah":"yimai-hatlaos", "title":payload["title"], "url":"/reader-plain/yemei-hatlaos/reviewed/yimai-hatlaos/", "sourceUrl":"/reader/reviewed/yimai-hatlaos", "segments":116}


def write_yereach_haeitanim(root: Path, out_dir: Path) -> dict[str, Any]:
    program = """import {pathToFileURL} from 'node:url';
const root=process.argv[1];
const {loadEdition,plainExport}=await import(pathToFileURL(root+'/src/lib/qualified-yereach-haeitanim.mjs'));
const {htmlExport}=await import(pathToFileURL(root+'/src/lib/qualified-yereach-haeitanim-formats.mjs'));
const d=await loadEdition(root);
console.log(JSON.stringify({title:d.title,files:Object.fromEntries(['txt','md','json','html'].map(f=>['index.'+f,f==='html'?htmlExport(d):plainExport(d,f)]))}));"""
    result = subprocess.run(["node", "--max-old-space-size=512", "--input-type=module", "-e", program, str(root)], capture_output=True, check=True, timeout=600, env={"PATH":os.environ.get("PATH", "/usr/bin:/bin"),"LANG":"C.UTF-8","TZ":"UTC"})
    payload = json.loads(result.stdout)
    out = out_dir / "yereach-haeitanim" / "reviewed" / "yereach-haeitanim"
    out.mkdir(parents=True, exist_ok=True)
    for name, text in payload["files"].items():
        (out / name).write_bytes(text.encode("utf-8"))
    return {"bookId":"yereach-haeitanim", "part":"reviewed", "torah":"yereach-haeitanim", "title":payload["title"], "url":"/reader-plain/yereach-haeitanim/reviewed/yereach-haeitanim/", "sourceUrl":"/reader/reviewed/yereach-haeitanim", "segments":260}


def write_sichos301308(root: Path, out_dir: Path) -> dict[str, Any]:
    """Use the actual authenticated exact63 Node exporter, not generic segment fallback."""
    program = """import {pathToFileURL} from 'node:url';
const root=process.argv[1];
const {loadEdition,plainExport}=await import(pathToFileURL(root+'/src/lib/qualified-sichos-301308.mjs'));
const d=await loadEdition(root);
console.log(JSON.stringify({title:d.title,files:Object.fromEntries(['txt','md','json','html'].map(f=>['index.'+f,plainExport(d,f)]))}));"""
    result = subprocess.run(["node", "--max-old-space-size=512", "--input-type=module", "-e", program, str(root)], capture_output=True, check=True, timeout=600)
    payload = json.loads(result.stdout)
    out = out_dir / "sichos-haran" / "reviewed" / "301-308"
    out.mkdir(parents=True, exist_ok=True)
    for name, text in payload["files"].items():
        (out / name).write_bytes(text.encode("utf-8"))
    return {"bookId":"sichos-haran", "part":"reviewed", "torah":"301-308", "title":payload["title"], "url":"/reader-plain/sichos-haran/reviewed/301-308/", "segments":63}

def is_sichos291300_archive(path: Path, reader_dir: Path) -> bool:
    """Exclude only this edition's independently conserved original-source archive."""
    return path.relative_to(reader_dir).parts[:2] == ("reviewed", "sichos-291300-sources")


def write_sichos291300(root: Path, out_dir: Path) -> dict[str, Any]:
    """Use the actual authenticated exact27 Node exporter, not generic segment fallback."""
    program = """import {pathToFileURL} from 'node:url';
const root=process.argv[1];
const {loadEdition,plainExport}=await import(pathToFileURL(root+'/src/lib/qualified-sichos-291300.mjs'));
const d=await loadEdition(root);
console.log(JSON.stringify({title:d.title,files:Object.fromEntries(['txt','md','json','html'].map(f=>['index.'+f,plainExport(d,f)]))}));"""
    result = subprocess.run(["node", "--max-old-space-size=512", "--input-type=module", "-e", program, str(root)], capture_output=True, check=True, timeout=600)
    payload = json.loads(result.stdout)
    out = out_dir / "sichos-haran" / "reviewed" / "291-300"
    out.mkdir(parents=True, exist_ok=True)
    for name, text in payload["files"].items():
        (out / name).write_bytes(text.encode("utf-8"))
    return {"bookId":"sichos-haran", "part":"reviewed", "torah":"291-300", "title":payload["title"], "url":"/reader-plain/sichos-haran/reviewed/291-300/", "segments":27}



def is_sichos281290_archive(path: Path, reader_dir: Path) -> bool:
    """Only the new archive namespace is excluded; ordinary legacy sources stay eligible."""
    return path.relative_to(reader_dir).parts[:2] == ("reviewed", "sichos-281290-sources")


def write_sichos281290(root: Path, out_dir: Path) -> dict[str, Any]:
    """Use the actual authenticated exact39 Node exporter, not generic segment fallback."""
    program = """import {pathToFileURL} from 'node:url';
const root=process.argv[1];
const {loadEdition,plainExport}=await import(pathToFileURL(root+'/src/lib/qualified-sichos-281290.mjs'));
const d=await loadEdition(root);
console.log(JSON.stringify({title:d.title,files:Object.fromEntries(['txt','md','json','html'].map(f=>['index.'+f,plainExport(d,f)]))}));"""
    result = subprocess.run(["node", "--max-old-space-size=512", "--input-type=module", "-e", program, str(root)], capture_output=True, check=True, timeout=600)
    payload = json.loads(result.stdout)
    out = out_dir / "sichos-haran" / "reviewed" / "281-290"
    out.mkdir(parents=True, exist_ok=True)
    for name, text in payload["files"].items():
        (out / name).write_bytes(text.encode("utf-8"))
    return {"bookId":"sichos-haran", "part":"reviewed", "torah":"281-290", "title":payload["title"], "url":"/reader-plain/sichos-haran/reviewed/281-290/", "segments":39}



def is_sichos271280_archive(path: Path, reader_dir: Path) -> bool:
    """Only the new archive namespace is excluded; ordinary legacy sources stay eligible."""
    return path.relative_to(reader_dir).parts[:2] == ("reviewed", "sichos-271280-sources")


def write_sichos271280(root: Path, out_dir: Path) -> dict[str, Any]:
    """Use the actual authenticated nullable Node exporter, not generic segment fallback."""
    program = """import {pathToFileURL} from 'node:url';
const root=process.argv[1];
const {loadEdition,plainExport}=await import(pathToFileURL(root+'/src/lib/qualified-sichos-271280.mjs'));
const d=await loadEdition(root);
console.log(JSON.stringify({title:d.title,files:Object.fromEntries(['txt','md','json','html'].map(f=>['index.'+f,plainExport(d,f)]))}));"""
    result = subprocess.run(["node", "--max-old-space-size=512", "--input-type=module", "-e", program, str(root)], capture_output=True, check=True, timeout=600)
    payload = json.loads(result.stdout)
    out = out_dir / "sichos-haran" / "reviewed" / "271-280"
    out.mkdir(parents=True, exist_ok=True)
    for name, text in payload["files"].items():
        (out / name).write_bytes(text.encode("utf-8"))
    return {"bookId":"sichos-haran", "part":"reviewed", "torah":"271-280", "title":payload["title"], "url":"/reader-plain/sichos-haran/reviewed/271-280/", "segments":41}


def strip_html(s: Any) -> str:
    if s is None:
        return ""
    s = str(s)
    s = re.sub(r"<br\s*/?>", "\n", s, flags=re.I)
    s = re.sub(r"</p\s*>", "\n\n", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    s = s.replace("\r\n", "\n").replace("\r", "\n")
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def first_text(obj: dict[str, Any], keys: tuple[str, ...]) -> str:
    for k in keys:
        v = obj.get(k)
        if v not in (None, ""):
            return strip_html(v)
    return ""


def slug_value(v: Any, default: str = "1") -> str:
    if v is None or v == "":
        return default
    return str(v).strip().strip("/") or default


def register_output_owner(path: Path, book: str, part: str, torah: str, owners: dict) -> str:
    """Never let another physical source overwrite a selected Tanach owner."""
    destination = Path(os.path.normpath(OUT_DIR / book / part / torah))
    source = path.relative_to(READER_DIR).as_posix()
    affected = (_ownership.protected_source(path, READER_DIR)
                or _repairs.selected(path, READER_DIR)
                or book.startswith("tanach-") or (book, part) == ("likutay-nanach", "tanach"))
    previous = owners.get(destination)
    if previous is not None and previous[0] != source and (affected or previous[1]):
        raise ValueError(f"Distinct physical export owners for {destination}: {previous[0]} and {source}")
    owners[destination] = (source, affected)
    return source


def infer_ids(path: Path, data: dict[str, Any]) -> tuple[str, str, str]:
    repaired_owner = _repairs.identity(path, READER_DIR)
    if repaired_owner is not None:
        return repaired_owner
    physical_owner = _ownership.identity(path, data, READER_DIR)
    if physical_owner is not None:
        return physical_owner
    rel = path.relative_to(READER_DIR)
    parts = rel.parts
    book = slug_value(data.get("bookId") or data.get("book") or parts[0])
    part = slug_value(data.get("part"), "1")
    torah = slug_value(data.get("torah") or data.get("section") or data.get("topic") or data.get("chapter"), "")

    # Infer from common filenames when top-level metadata is absent.
    stem = path.stem
    m = re.search(r"(?:section|topic|torah|halacha|chapter|letter|siman|mishna)-([\w\-]+)$", stem)
    if not torah and m:
        torah = m.group(1)
    if not torah and stem not in {"index", "catalog"}:
        torah = stem

    for p in parts[1:-1]:
        m = re.match(r"(?:part|volume)-(\d+)$", p)
        if m and data.get("part") in (None, ""):
            part = m.group(1)
            break

    return book, part, torah or "1"


def title_for(data: dict[str, Any], fallback: str) -> str:
    return strip_html(data.get("title") or data.get("hebrewTitle") or data.get("h") or data.get("t") or fallback)


def collect_segments(data: dict[str, Any], *, include_verse: bool = False) -> list[dict[str, Any]]:
    segs = data.get("segments")
    if not isinstance(segs, list):
        return []
    out = []
    lh1 = data.get("lh1BookSource", {}).get("volume") == 1
    for i, seg in enumerate(_segment_order.in_reading_order(segs, data), 1):
        if not isinstance(seg, dict):
            continue
        idx = seg.get("index") or seg.get("n") or i
        if lh1:
            row = {"index": idx, "he": seg["he_nikud"], "en": seg["en"]}
            if seg.get("lh1Role"):
                row["label"] = "Unnumbered source"
            out.append(row)
            continue
        he = first_text(seg, HE_KEYS)
        # In verse-by-verse commentary these are consecutive source fields,
        # not alternative readings. Never discard the verse/introduction when
        # commentary_he is present, nor repeat it when it was the fallback.
        verse = strip_html(seg.get("verse")) if include_verse else ""
        if verse and verse != he:
            he = verse + ("\n\n" + he if he else "")
        en = first_text(seg, EN_KEYS)
        if he or en:
            out.append({"index": idx, "he": he, "en": en})
    return out


def html_page(title: str, hebrew_title: str, source_url: str | None, txt_url: str, md_url: str, raw_url: str, segments: list[dict[str, Any]], plain_url: str, document_blocks=()) -> str:
    rows = []
    for seg in segments:
        raw_index = str(seg["index"])
        idx = html.escape(raw_index)
        label = html.escape(seg.get("label") or f"Segment {raw_index}")
        he = html.escape(seg.get("he") or "")
        en = html.escape(seg.get("en") or "")
        if "blocks" in seg:
            body = "".join(f'<h3>{html.escape(label)} ({lang.upper()})</h3><div class="{lang}" dir="{"rtl" if lang == "he" else "ltr"}" lang="{lang}">{html.escape(text)}</div>' for label, lang, text in seg["blocks"])
            rows.append(f'<section id="segment-{idx}" class="segment"><h2>Segment {idx}</h2>{body}</section>')
            continue
        rows.append(f"""
<section id="segment-{idx}" class="segment">
  <h2>{label}</h2>
  {f'<div class="he" dir="rtl" lang="he">{he}</div>' if he else ''}
  {f'<div class="en" dir="ltr" lang="en">{en}</div>' if en else ''}
</section>""")
    toc = "\n".join(f'<li><a href="#segment-{html.escape(str(s["index"]))}">{html.escape(s.get("label") or ("Segment " + str(s["index"])))}</a></li>' for s in segments)
    canonical_url = source_url or plain_url
    human_link = f' · <a href="{html.escape(source_url)}">Human reader page</a>' if source_url else ''
    document_apparatus = ''.join(f'<aside><h2>{html.escape(label)}</h2><div lang="{lang}" dir="{"rtl" if lang == "he" else "ltr"}" style="white-space:pre-wrap">{html.escape(text)}</div></aside>' for label, lang, text in document_blocks)
    desc_text = ' '.join((segments[0].get('en') or segments[0].get('he') or title).split())[:260]
    json_ld = json.dumps({
        "@context": "https://schema.org",
        "@type": "DigitalDocument",
        "name": title,
        "headline": title,
        "alternateName": hebrew_title or None,
        "inLanguage": ["he", "en"],
        "isPartOf": {"@type": "WebSite", "name": "A Jew - Breslov Torah Library", "url": "https://ajew.org"},
        "url": "https://ajew.org" + plain_url,
        "mainEntityOfPage": "https://ajew.org" + canonical_url,
        "encoding": [
            {"@type": "MediaObject", "encodingFormat": "text/plain", "contentUrl": "https://ajew.org" + plain_url + "index.txt"},
            {"@type": "MediaObject", "encodingFormat": "text/markdown", "contentUrl": "https://ajew.org" + plain_url + "index.md"},
            {"@type": "MediaObject", "encodingFormat": "application/json", "contentUrl": "https://ajew.org" + plain_url + "index.json"}
        ]
    }, ensure_ascii=False)
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)} — Plain Text | A Jew</title>
<meta name="description" content="{html.escape(desc_text)}">
<meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large">
<link rel="canonical" href="https://ajew.org{html.escape(canonical_url)}">
<link rel="alternate" type="text/html" title="Plain text HTML" href="https://ajew.org{html.escape(plain_url)}">
<link rel="alternate" type="text/plain" title="Plain text" href="https://ajew.org{html.escape(plain_url)}index.txt">
<link rel="alternate" type="text/markdown" title="Markdown" href="https://ajew.org{html.escape(plain_url)}index.md">
<link rel="alternate" type="application/json" title="Structured JSON" href="https://ajew.org{html.escape(plain_url)}index.json">
<script type="application/ld+json">{json_ld}</script>
<style>
body{{font-family:system-ui,-apple-system,Segoe UI,Arial,sans-serif;line-height:1.65;max-width:980px;margin:0 auto;padding:24px;color:#171717;background:#fff}}
header{{border-bottom:1px solid #ddd;margin-bottom:24px;padding-bottom:16px}}
nav a{{margin-right:12px}} .he{{font-size:1.25rem;text-align:right;margin:12px 0;white-space:pre-wrap}} .en{{font-size:1.05rem;margin:12px 0;white-space:pre-wrap}}
.segment{{border-bottom:1px solid #eee;padding:18px 0}} h2{{font-size:1rem;color:#555}} .heb-title{{font-size:1.4rem;text-align:right}}
</style>
</head>
<body>
<header>
  <p><a href="/reader-plain/">Plain reader index</a>{human_link} · <a href="{html.escape(txt_url)}">TXT</a> · <a href="{html.escape(md_url)}">Markdown</a> · <a href="{html.escape(raw_url)}">Raw JSON</a></p>
  <h1>{html.escape(title)}</h1>
  {f'<div class="heb-title" dir="rtl" lang="he">{html.escape(hebrew_title)}</div>' if hebrew_title else ''}
</header>
<nav aria-label="Table of contents"><ol>{toc}</ol></nav>
<main>
{document_apparatus + ''.join(rows)}
</main>
</body>
</html>
"""


def write_teaching(path: Path, data: dict[str, Any], book: str, part: str, torah: str) -> dict[str, Any] | None:
    if book == "likutay-halachos" and "sourcePublication" in data:
        publication = data["sourcePublication"]
        if not isinstance(publication, dict) or publication.get("schema") != "lh-authenticated-publication-v1":
            raise ValueError("Unsupported LH source publication; no unqualified fallback")
        source_url = _navigation.human_source_url(path, READER_DIR, f"/reader/{book}/{part}/{torah}")
        return _lh_publication.write_publication(OUT_DIR, data, book, part, torah, source_url)
    selected_repair = _repairs.selected(path, READER_DIR)
    segments = (_repairs.project(data, layered=book == _repairs.PNC) if selected_repair
                else collect_segments(data, include_verse=(book, part) == ("likutay-nanach", "tanach")))
    if selected_repair:
        for seg in segments:
            seg["blocks"] = _repairs.readable_blocks(seg, layered=book == _repairs.PNC)
    if not segments:
        return None
    title = title_for(data, f"{book} {part}/{torah}")
    hebrew_title = strip_html(data.get("hebrewTitle") or data.get("h") or "")
    source_url = _navigation.human_source_url(path, READER_DIR, f"/reader/{book}/{part}/{torah}")
    # A held human route must not move or rename the existing plain destination.
    plain_url = f"/reader-plain/{book}/{part}/{torah}/"
    source_reference = source_url or "/reader/" + path.relative_to(READER_DIR).as_posix()
    if source_url is None:
        print("Held human route: " + json.dumps({"input": path.relative_to(READER_DIR).as_posix(), "plainUrl": plain_url}, ensure_ascii=False), file=sys.stderr)
    out = OUT_DIR / book / part / torah
    out.mkdir(parents=True, exist_ok=True)

    txt_lines = [title]
    if hebrew_title:
        txt_lines.append(hebrew_title)
    txt_lines += [f"Source: https://ajew.org{source_reference}", ""]
    md_lines = [f"# {title}"]
    if hebrew_title:
        md_lines.append(f"\n<div dir=\"rtl\">{hebrew_title}</div>")
    md_lines.append(f"\nSource: https://ajew.org{source_reference}\n")
    document_blocks = []
    if selected_repair:
        for field in ('author', 'hebrewAuthor', 'license', 'source', 'sourceRef', 'notes', 'sourceNotes', 'methodology', 'layerAvailability', 'superReaderCoverageNote'):
            if field in data:
                document_blocks.extend(_repairs.apparatus_blocks(field, data[field]))
        for label, lang, text in document_blocks:
            txt_lines += [label + ':', text, '']
            md_lines += [f'## {label}\n', text, '']
    for seg in segments:
        idx = seg["index"]
        label = seg.get("label") or f"Segment {idx}"
        txt_lines.append(label)
        md_lines.append(f"\n## {label}\n")
        if "blocks" in seg:
            for label, lang, text in seg["blocks"]:
                txt_lines += [f"{label} ({lang.upper()}):", text, ""]
                md_lines += [f"### {label} ({lang.upper()})\n", text, ""]
            continue
        if seg.get("he"):
            txt_lines += ["HE:", seg["he"], ""]
            md_lines.append(f"<div dir=\"rtl\" lang=\"he\">\n\n{seg['he']}\n\n</div>\n")
        if seg.get("en"):
            txt_lines += ["EN:", seg["en"], ""]
            md_lines.append(f"{seg['en']}\n")

    (out / "index.txt").write_text("\n".join(txt_lines).strip() + "\n", encoding="utf-8")
    (out / "index.md").write_text("\n".join(md_lines).strip() + "\n", encoding="utf-8")
    raw = {
        "bookId": book,
        "part": part,
        "torah": torah,
        "title": title,
        "hebrewTitle": hebrew_title,
        "sourceUrl": source_url,
        "plainUrl": f"/reader-plain/{book}/{part}/{torah}/",
        "segments": segments,
    }
    if selected_repair:
        raw.update({"schema": "reader-plain-source-projection-v1",
                    "documentBlocks": document_blocks,
                    "sourceFile": "/reader/" + path.relative_to(READER_DIR).as_posix(),
                    "sourceMetadata": {k: v for k, v in data.items() if k != "segments"}})
    (out / "index.json").write_text(json.dumps(raw, ensure_ascii=False, indent=2), encoding="utf-8")
    (out / "index.html").write_text(html_page(title, hebrew_title, source_url, plain_url + "index.txt", plain_url + "index.md", plain_url + "index.json", segments, plain_url, document_blocks), encoding="utf-8")
    return {"bookId": book, "part": part, "torah": torah, "title": title, "hebrewTitle": hebrew_title, "url": f"/reader-plain/{book}/{part}/{torah}/", "sourceUrl": source_url, "segments": len(segments)}


def write_known_quoted_passages() -> list[str]:
    """Write stable locator pages for cited passages that live outside the book users name."""
    out = OUT_DIR / "quoted-passages" / "adir-beracha"
    out.mkdir(parents=True, exist_ok=True)
    source_paths = [
        READER_DIR / "likutay-nanach" / "tanach" / "tanach-shmuel.json",
        READER_DIR / "likutay-nanach" / "volume-2" / "chapter-2.json",
    ]
    matches: list[tuple[str, int, str]] = []
    for path in source_paths:
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            continue
        for i, seg in enumerate(data.get("segments", []), 1):
            text = seg.get("commentary_he") or seg.get("he") or ""
            if "ברוך" in text and "רכ" in text and "תוספת" in text and "אדיר" in text:
                matches.append((str(path.relative_to(ROOT)), i, text))
    lines = [
        "Adir BaMurom beracha / tosafah quoted passage — AI-readable locator",
        "",
        "This exact paragraph is on ajew.org inside Likutay Nanach commentary pages that quote/cite Adir BaMurom.",
        "Direct stable URL: https://ajew.org/reader-plain/quoted-passages/adir-beracha/index.txt",
        "",
    ]
    for src, i, text in matches:
        lines += [f"Source file: {src}", f"Segment: {i}", "", text, "", "---", ""]
    content = "\n".join(lines).strip() + "\n"
    (out / "index.txt").write_text(content, encoding="utf-8")
    (out / "index.md").write_text("# " + content, encoding="utf-8")
    (out / "index.html").write_text(
        "<!doctype html><meta charset=utf-8><title>Adir beracha quoted passage</title>"
        "<meta name='robots' content='index,follow,max-snippet:-1'>"
        "<link rel='alternate' type='text/plain' href='/reader-plain/quoted-passages/adir-beracha/index.txt'>"
        "<link rel='alternate' type='text/markdown' href='/reader-plain/quoted-passages/adir-beracha/index.md'>"
        "<h1>Adir BaMurom beracha / tosafah quoted passage</h1>"
        f"<pre dir='rtl' style='white-space:pre-wrap;font-size:18px;line-height:1.7'>{html.escape(content)}</pre>",
        encoding="utf-8",
    )
    return [
        "https://ajew.org/reader-plain/quoted-passages/adir-beracha/",
        "https://ajew.org/reader-plain/quoted-passages/adir-beracha/index.txt",
        "https://ajew.org/reader-plain/quoted-passages/adir-beracha/index.md",
    ]


def main() -> None:
    def rimzei_source_order() -> dict[str, int]:
        """Qualify only the selected thirteen-section physical owner, not other books."""
        book = 'rimzei-hamaasiyos'
        directory = READER_DIR / book
        if directory.is_symlink():
            raise ValueError('Symlink Rimzei source namespace')
        if not directory.exists():
            return {}
        if any(p.is_symlink() for p in directory.rglob('*')):
            raise ValueError('Symlink Rimzei source/index')
        books = _ownership.read_object(READER_DIR / 'catalog.json').get('books', [])
        owners = [b for b in books if isinstance(b, dict) and b.get('id') == book]
        if len(owners) != 1:
            raise ValueError('Missing/ambiguous Rimzei catalog owner')
        parts = owners[0].get('parts')
        if (not isinstance(parts, list) or len(parts) != 1 or not isinstance(parts[0], dict)
                or parts[0].get('part') != 1 or parts[0].get('totalTorahs') != 13
                or parts[0].get('indexUrl') != f'/reader/{book}/index.json'):
            raise ValueError('Invalid Rimzei catalog part')
        index = _ownership.read_object(directory / 'index.json')
        items = index.get('torahs', [])
        if (index.get('book') != book or index.get('part') != 1
                or index.get('totalTorahs') != 13
                or [i.get('number') for i in items] != list(range(1, 14))):
            raise ValueError('Incomplete/ambiguous Rimzei source index')
        if {p.relative_to(READER_DIR).as_posix() for p in directory.rglob('*.json')} != {f'{book}/section-{i["number"]}.json' for i in items} | {f'{book}/index.json'}:
            raise ValueError('Missing/unexpected Rimzei source owner')
        order = {}
        for rank, item in enumerate(items):
            n = item['number']
            path = directory / f'section-{n}.json'
            data = _ownership.source_data(path, collect_segments)
            if (infer_ids(path, data) != (book, '1', str(n))
                    or item.get('url') != f'/reader/{book}/1/{n}'
                    or any(data.get(k) != item.get(k) for k in ('title', 'hebrewTitle'))
                    or len(data['segments']) != item.get('paragraphs')):
                raise ValueError(f'Rimzei physical source/index mismatch: {path}')
            order[path.relative_to(READER_DIR).as_posix()] = rank
        return order

    tanach_bindings = _ownership.preflight(READER_DIR, collect_segments)
    repair_bindings = _repairs.preflight(READER_DIR, infer_ids)
    rimzei_order = rimzei_source_order()
    # BEGIN Volumes 12–13 edition preflight
    lh1213 = _load_sibling('lh1213_edition')
    lh1213_bindings = {lh1213.ROUTES[url].relative_to(Path('public/reader')): (chapter,pins)
                     for url,(chapter,pins) in lh1213.qualified(ROOT).items()} if (ROOT / lh1213.PROJECTION).exists() else {}
    # END Volumes 12–13 edition preflight
    lh1213_aliases = lh1213.plain_aliases(READER_DIR, lh1213_bindings)
    lh18 = None
    lh18_bindings = {}
    lh18_app_aliases = set()
    lh_part3 = READER_DIR / 'likutay-halachos/part-3'
    if lh_part3.exists() or lh_part3.is_symlink():
        lh18 = _load_sibling('lh18_plain_exports')
        lh18_bindings, lh18_app_aliases = lh18.preflight(ROOT, READER_DIR, infer_ids, collect_segments, SKIP_DIRS,
                                                       lh1213_bindings, lh1213_aliases)
    # BEGIN Volume 20 plain export integration
    lh20 = None
    lh20_bindings, lh20_aliases = {}, set()
    if any(p.exists() or p.is_symlink() for p in (ROOT / 'src/data/lh20-reader.json', ROOT / 'src/data/lh20-plain-exports.json')):
        from types import SimpleNamespace
        lh20 = _load_sibling('lh20_plain_exports')
        producer = SimpleNamespace(READER_DIR=READER_DIR, SKIP_DIRS=SKIP_DIRS,
                                   infer_ids=infer_ids, collect_segments=collect_segments, _navigation=_navigation)
        lh20_bindings, lh20_aliases = lh20.preflight(ROOT, producer)
    lh20_source_paths = {path.as_posix() for path in lh20_bindings}
    # END Volume 20 plain export integration
    lh10 = _load_sibling('lh10_edition')
    lh10_bindings = {lh10.ROUTES[url].relative_to(Path('public/reader')): (chapter,pins)
                     for url,(chapter,pins) in lh10.qualified(ROOT).items()} if (ROOT / lh10.PROJECTION).exists() else {}
    # BEGIN Volume 11 edition preflight
    lh11 = _load_sibling('lh11_edition')
    lh11_bindings = {lh11.ROUTES[url].relative_to(Path('public/reader')): (chapter,pins)
                     for url,(chapter,pins) in lh11.qualified(ROOT).items()} if (ROOT / lh11.PROJECTION).exists() else {}
    # END Volume 11 edition preflight
    lh89 = _load_sibling('lh89_edition')
    lh89_bindings = {lh89.ROUTES[url].relative_to(Path("public/reader")): chapter
                      for url, chapter in lh89.qualified(ROOT).items()} if (ROOT / lh89.PROJECTION).exists() else {}
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    OUT_DIR.mkdir(parents=True)

    entries: list[dict[str, Any]] = []
    output_owners: dict = {}
    entry_sources: dict = {}
    lh10_entries = []
    lh89_entries = []
    # BEGIN Volumes 12–13 entries
    lh1213_entries = []
    # END Volumes 12–13 entries
    # BEGIN Volume 11 entries
    lh11_entries = []
    # END Volume 11 entries
    aitzoas_edition = None
    for path in sorted(READER_DIR.rglob("*.json")):
        rel = path.relative_to(READER_DIR)
        if rel in lh89_bindings:
            chapter = lh89_bindings[rel]
            torah = chapter['url'].rsplit('/', 1)[-1]
            source = register_output_owner(path, lh89.BOOK, lh89.PART, torah, output_owners)
            entry = write_teaching(path, lh89.teaching_data(chapter), lh89.BOOK, lh89.PART, torah)
            if entry is None:
                raise ValueError(f'Missing Volume 8–9 export: {torah}')
            lh89_entries.append((chapter, entry))
            entry_sources[id(entry)] = source
            entries.append(entry)
            continue
        if rel in lh10_bindings:
            chapter,pins = lh10_bindings[rel]
            torah = chapter['url'].rsplit('/',1)[-1]
            source = register_output_owner(path, lh10.BOOK, lh10.PART, torah, output_owners)
            entry = write_teaching(path, lh10.plain_data(chapter,pins), lh10.BOOK, lh10.PART, torah)
            if entry is None:
                raise ValueError(f'Missing Volume 10 plain export: {torah}')
            lh10_entries.append((torah, chapter['url'], entry))
            entry_sources[id(entry)] = source
            entries.append(entry)
            continue
        # BEGIN Volumes 12–13 section writer
        if rel in lh1213_aliases:
            continue
        if rel in lh1213_bindings:
            chapter,pins = lh1213_bindings[rel]
            torah = chapter['url'].rsplit('/',1)[-1]
            source = register_output_owner(path, lh1213.BOOK, lh1213.PART, torah, output_owners)
            entry = write_teaching(path, lh1213.plain_data(chapter,pins), lh1213.BOOK, lh1213.PART, torah)
            if entry is None:
                raise ValueError(f'Missing Volumes 12–13 plain export: {torah}')
            lh1213_entries.append((torah, chapter['url'], entry))
            entry_sources[id(entry)] = source
            entries.append(entry)
            continue
        # END Volumes 12–13 section writer
        # BEGIN Volume 11 section writer
        if rel in lh11_bindings:
            chapter,pins = lh11_bindings[rel]
            torah = chapter['url'].rsplit('/',1)[-1]
            source = register_output_owner(path, lh11.BOOK, lh11.PART, torah, output_owners)
            entry = write_teaching(path, lh11.plain_data(chapter,pins), lh11.BOOK, lh11.PART, torah)
            if entry is None:
                raise ValueError(f'Missing Volume 11 plain export: {torah}')
            lh11_entries.append((torah, chapter['url'], entry))
            entry_sources[id(entry)] = source
            entries.append(entry)
            continue
        # END Volume 11 section writer
        # BEGIN Volume 20 plain section writer
        if rel in lh20_aliases:
            continue
        if lh20 is not None and rel in lh20_bindings:
            prepared = lh20_bindings[rel]
            source = register_output_owner(path, lh20.BOOK, lh20.PART, prepared[1]['torah'], output_owners)
            entry = lh20.write_section(OUT_DIR, prepared)
            entry_sources[id(entry)] = source
            entries.append(entry)
            continue
        # END Volume 20 plain section writer
        if rel in lh18_app_aliases:
            continue  # App JSON stays public; only the authenticated owner writes plain output.
        if lh18 is not None and rel in lh18_bindings:
            binding = lh18_bindings[rel]
            source = register_output_owner(path, lh18.BOOK, lh18.PART, binding[1]['torah'], output_owners)
            entry = lh18.write_section(OUT_DIR, binding)
            entry_sources[id(entry)] = source
            entries.append(entry)
            continue
        if rel.parts[:2] == ("reviewed", "yereach-haeitanim-sources"):
            continue
        if rel.parts == ("reviewed", "yereach-haeitanim.json"):
            entries.append(write_yereach_haeitanim(ROOT, OUT_DIR))
            continue
        if rel.parts[0] == "yereach-haeitanim":
            if not (READER_DIR / "reviewed" / "yereach-haeitanim.json").is_file():
                raise ValueError("Missing current edition; no historical export fallback")
            continue
        if rel.parts[:2] == ("reviewed", "yimai-hatlaos-sources"):
            continue
        if rel.parts == ("reviewed", "yimai-hatlaos.json"):
            entries.append(write_yimai_hatlaos(ROOT, OUT_DIR))
            continue
        if rel.parts[0] == "yemei-hatlaos":
            if not (READER_DIR / "reviewed" / "yimai-hatlaos.json").is_file():
                raise ValueError("Missing current Yimai edition; no historical export fallback")
            continue
        if is_sichos301308_archive(path, READER_DIR):
            continue
        if rel.parts == ("reviewed", "sichos-301-308.json"):
            entries.append(write_sichos301308(ROOT, OUT_DIR))
            continue
        if is_sichos291300_archive(path, READER_DIR):
            continue
        if rel.parts == ("reviewed", "sichos-291-300.json"):
            entries.append(write_sichos291300(ROOT, OUT_DIR))
            continue
        if is_sichos281290_archive(path, READER_DIR):
            continue  # exact281290 archive exclusion precedes ordinary ingestion
        if rel.parts == ("reviewed", "sichos-281-290.json"):
            entries.append(write_sichos281290(ROOT, OUT_DIR))
            continue
        if is_aitzoas_archive(path, READER_DIR) or is_wrapup_archive(path, READER_DIR) or is_sichos221230_archive(path, READER_DIR) or is_sichos231240_archive(path, READER_DIR) or is_sichos241250_archive(path, READER_DIR) or is_sichos251260_archive(path, READER_DIR) or is_sichos261270_archive(path, READER_DIR) or is_sichos271280_archive(path, READER_DIR):
            continue  # retained originals/wrappers are not plain selected editions
        if rel.parts and rel.parts[0] in SKIP_DIRS:
            continue
        if rel.parts == ("reviewed", "sichos-271-280.json"):
            entries.append(write_sichos271280(ROOT, OUT_DIR))
            continue
        if path.name in {"index.json", "catalog.json"}:
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            if is_aitzoas_source(path, READER_DIR) or is_wrapup_source(path, READER_DIR):
                raise  # exact current qualification projection cannot be skipped
            continue
        if is_aitzoas_source(path, READER_DIR):
            if aitzoas_edition is None:
                aitzoas_edition = load_aitzoas_edition(ROOT)
            section = aitzoas_checked_section(aitzoas_edition, path, data, READER_DIR)
            files, entry = aitzoas_section_exports(aitzoas_edition, section)
            out = OUT_DIR / AITZOAS_BOOK / "1" / str(section)
            out.mkdir(parents=True, exist_ok=True)
            for name, raw in files.items():
                (out / name).write_bytes(raw)
            entries.append(entry)
            continue
        if is_reviewed_source(path, READER_DIR):
            entries.append(write_plain(path, data, OUT_DIR))
            continue
        if is_alim_source(path, READER_DIR):
            entries.append(alim_write_plain(path, data, OUT_DIR))
            continue
        if is_wrapup_source(path, READER_DIR):
            entries.append(wrapup_write_plain(path, data, OUT_DIR))
            continue
        if not isinstance(data, dict) or not isinstance(data.get("segments"), list):
            continue
        book, part, torah = infer_ids(path, data)
        source = register_output_owner(path, book, part, torah, output_owners)
        entry = write_teaching(path, data, book, part, torah)
        if entry:
            entry_sources[id(entry)] = source
            entries.append(entry)

    entries.sort(key=lambda e: (e["bookId"], str(e["part"]), str(e["torah"])))
    for repaired_book in (_repairs.PNC, 'likutay-nanach'):
        slots = [i for i, e in enumerate(entries) if e['bookId'] == repaired_book]
        ordered = _repairs.reading_order([entries[i] for i in slots], READER_DIR)
        for i, row in zip(slots, ordered):
            entries[i] = row
    _ownership.validate_entries(entries, entry_sources, tanach_bindings)
    _repairs.validate_entries(entries, entry_sources, repair_bindings)
    _navigation.harden_section_links(OUT_DIR, entries)
    held_catalog_sources = _navigation.reconcile_catalog_sources(OUT_DIR, entries)
    if held_catalog_sources:
        print("Held overwritten human exports: " + json.dumps(held_catalog_sources, ensure_ascii=False), file=sys.stderr)
    for chapter, entry in lh89_entries:
        lh89.label_plain_export(OUT_DIR, chapter, entry)
    for torah, expected_url, entry in lh10_entries:
        if entry.get('sourceUrl') != expected_url:
            raise ValueError(f'Volume 10 plain export lost its canonical owner: {expected_url}')
        # Hash the published bytes after the shared HTML link hardener runs.
        lh10.label_plain_export(OUT_DIR, torah, entry)
    # BEGIN Volumes 12–13 labels
    for torah, expected_url, entry in lh1213_entries:
        if entry.get('sourceUrl') != expected_url:
            raise ValueError(f'Volumes 12–13 plain export lost its canonical owner: {expected_url}')
        # Hash the published bytes after the shared HTML link hardener runs.
        lh1213.label_plain_export(OUT_DIR, torah, entry)
    # END Volumes 12–13 labels
    # BEGIN Volume 11 labels
    for torah, expected_url, entry in lh11_entries:
        if entry.get('sourceUrl') != expected_url:
            raise ValueError(f'Volume 11 plain export lost its canonical owner: {expected_url}')
        # Hash the published bytes after the shared HTML link hardener runs.
        lh11.label_plain_export(OUT_DIR, torah, entry)
    # END Volume 11 labels
    (OUT_DIR / "index.json").write_text(json.dumps({"generatedFor": "ajew.org", "total": len(entries), "entries": entries}, ensure_ascii=False, indent=2), encoding="utf-8")
    by_book: dict[str, list[dict[str, Any]]] = {}
    for e in entries:
        by_book.setdefault(e["bookId"], []).append(e)

    quoted_urls = write_known_quoted_passages()
    sitemap_urls = ["https://ajew.org/reader-plain/", "https://ajew.org/plain-text/", "https://ajew.org/ai.txt"]
    sitemap_urls += [f"https://ajew.org{e['url']}" for e in entries]
    sitemap_urls += [f"https://ajew.org/reader-plain/{book}/" for book in sorted(by_book)]
    sitemap_urls += [f"https://ajew.org/reader-plain/{book}/full.txt" for book in sorted(by_book)]
    sitemap_urls += [f"https://ajew.org/reader-plain/{book}/full.md" for book in sorted(by_book)]
    sitemap_urls += [f"https://ajew.org/reader/{book}/full.txt" for book in sorted(by_book)]
    sitemap_urls += [f"https://ajew.org/reader/{book}/full.md" for book in sorted(by_book)]
    sitemap_urls += quoted_urls
    # De-duplicate while preserving order.
    sitemap_urls = list(dict.fromkeys(sitemap_urls))
    (OUT_DIR / "sitemap.txt").write_text("\n".join(sitemap_urls) + "\n", encoding="utf-8")
    xml_urls = "\n".join(
        f"  <url><loc>{html.escape(url)}</loc><changefreq>monthly</changefreq><priority>{'0.65' if url.endswith('/full.txt') or url.endswith('/full.md') else '0.45'}</priority></url>"
        for url in sitemap_urls
    )
    (OUT_DIR / "sitemap.xml").write_text(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
        "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n"
        f"{xml_urls}\n"
        "</urlset>\n",
        encoding="utf-8",
    )

    qualified_primary_books = {owner[0] for owner in tanach_bindings.values() if owner[0] != "likutay-nanach"}
    book_links = []
    for book, rows in sorted(by_book.items()):
        if book in {_repairs.PNC, "likutay-nanach"}:
            rows = _repairs.reading_order(rows, READER_DIR)
        if book in qualified_primary_books:
            rows = sorted(rows, key=lambda r: (int(r["part"]), int(r["torah"])))
        if book == 'rimzei-hamaasiyos':
            sources = [entry_sources.get(id(r)) for r in rows]
            if len(sources) != len(rimzei_order) or set(sources) != set(rimzei_order):
                raise ValueError('Rimzei full book requires every physical indexed owner once')
            rows = sorted(rows, key=lambda r: rimzei_order[entry_sources[id(r)]])
        if book == "likutay-halachos":
            rows = _lh_publication.reading_order(rows, READER_DIR)
            if lh18 is not None:
                rows = lh18.aggregate(rows, entry_sources)
            # BEGIN Volume 20 aggregate order
            if lh20 is not None:
                rows = lh20.aggregate(rows)
            # END Volume 20 aggregate order
        if book == "yisroel-karduner":
            # BEGIN Karduner Volume 11 aggregate
            if (READER_DIR / book / 'part-2/index.json').is_file():
                older = {r["url"] for r in rows if str(r["part"]) == "1"}
                current = [r for r in rows if str(r["part"]) == "2"]
                expected = [f"/reader-plain/{book}/2/{n}/" for n in range(1, 26)]
                # V11 entry 26 is an original image only. The previous edition's
                # individual routes stay intact, including its complete-he.txt.
                if (older != {f"/reader-plain/{book}/1/{n}/" for n in range(1, 26)}
                        or sorted(r["url"] for r in current) != sorted(expected)
                        or len(rows) != len(older) + len(current)):
                    raise ValueError("Incomplete or ambiguous Karduner edition exports")
                rows = sorted(current, key=lambda r: int(r["torah"]))
            else:
                rows = sorted(rows, key=lambda r: int(r["torah"]))
                if [r["url"] for r in rows] != [f"/reader-plain/{book}/1/{n}/" for n in range(1, 26)]:
                    raise ValueError("Karduner full text must include the complete edition in print order")
            # END Karduner Volume 11 aggregate
        if book == AITZOAS_BOOK:
            expected = [f"/reader-plain/{AITZOAS_BOOK}/1/{s}/" for s in range(1, 7)]
            if [r["url"] for r in rows] != expected:
                raise ValueError("Aitzoas full book requires exactly six canonical sections once")
        bdir = OUT_DIR / book
        bdir.mkdir(exist_ok=True)
        full_txt: list[str] = [f"{book} — complete plain text", f"Source index: https://ajew.org/reader/{book}/", "", "Sections:"]
        full_md: list[str] = [f"# {book} — complete plain text", f"\nSource index: https://ajew.org/reader/{book}/\n", "## Sections"]
        for r in rows:
            rel_url = r["url"].split(f"/reader-plain/{book}/", 1)[1]
            full_txt.append(f"- {r['title']} — https://ajew.org{r['url']}index.txt")
            full_md.append(f"- [{r['title']}]({r['url']}) — [TXT]({r['url']}index.txt)")
        full_txt.append("\n\n====================\n")
        full_md.append("\n---\n")
        for r in rows:
            sec_txt = (OUT_DIR / r["url"].strip("/") .replace("reader-plain/", "") / "index.txt")
            sec_md = (OUT_DIR / r["url"].strip("/") .replace("reader-plain/", "") / "index.md")
            if book == AITZOAS_BOOK and (not sec_txt.is_file() or not sec_md.is_file()):
                raise ValueError("Missing canonical Aitzoas plain section in full-book assembly")
            # BEGIN Volume 20 exact aggregate bytes
            if r.get('editionVolume') == 20 and entry_sources.get(id(r)) in lh20_source_paths:
                full_txt += [f"\n\n# {r['title']}", f"URL: https://ajew.org{r['url']}\n", sec_txt.read_bytes().decode('utf-8')]
                full_md += [f"\n\n# {r['title']}", f"\nURL: https://ajew.org{r['url']}\n", sec_md.read_bytes().decode('utf-8')]
                continue
            # END Volume 20 exact aggregate bytes
            if sec_txt.exists():
                full_txt += [f"\n\n# {r['title']}", f"URL: https://ajew.org{r['url']}\n", sec_txt.read_bytes().decode("utf-8") if book == AITZOAS_BOOK or r["url"] in {"/reader-plain/sichos-haran/reviewed/301-308/","/reader-plain/sichos-haran/reviewed/291-300/","/reader-plain/sichos-haran/reviewed/281-290/","/reader-plain/sichos-haran/reviewed/271-280/","/reader-plain/chayey-moharan/reviewed/14-58/", "/reader-plain/alim-litrufa/reviewed/part-2-17-62-63/", "/reader-plain/reviewed/wrapup-18-19-92-209/"} else sec_txt.read_text(encoding="utf-8")]
            if sec_md.exists():
                full_md += [f"\n\n# {r['title']}", f"\nURL: https://ajew.org{r['url']}\n", sec_md.read_bytes().decode("utf-8") if book == AITZOAS_BOOK or r["url"] in {"/reader-plain/sichos-haran/reviewed/301-308/","/reader-plain/sichos-haran/reviewed/291-300/","/reader-plain/sichos-haran/reviewed/281-290/","/reader-plain/sichos-haran/reviewed/271-280/","/reader-plain/chayey-moharan/reviewed/14-58/", "/reader-plain/alim-litrufa/reviewed/part-2-17-62-63/", "/reader-plain/reviewed/wrapup-18-19-92-209/"} else sec_md.read_text(encoding="utf-8")]
        if book == AITZOAS_BOOK:
            # Do not strip or newline-normalize exact qualified fields.
            (bdir / "full.txt").write_bytes(("\n".join(full_txt) + "\n").encode("utf-8"))
            (bdir / "full.md").write_bytes(("\n".join(full_md) + "\n").encode("utf-8"))
        else:
            (bdir / "full.txt").write_text("\n".join(full_txt).strip() + "\n", encoding="utf-8")
            (bdir / "full.md").write_text("\n".join(full_md).strip() + "\n", encoding="utf-8")
        items = "\n".join(f'<li><a href="{html.escape(r["url"])}">{html.escape(r["title"])}</a> <small>({r["segments"]} segments)</small></li>' for r in rows)
        (bdir / "index.html").write_text(f"<!doctype html><meta charset=utf-8><title>{html.escape(book)} complete plain text</title><meta name='description' content='Complete static plain text for {html.escape(book)} on ajew.org, with all sections in one crawlable file.'><meta name='robots' content='index,follow,max-snippet:-1'><link rel='alternate' type='text/plain' href='/reader-plain/{html.escape(book)}/full.txt'><link rel='alternate' type='text/markdown' href='/reader-plain/{html.escape(book)}/full.md'><h1>{html.escape(book)}</h1><p><a href='/reader-plain/'>All books</a> · <a href='/reader-plain/{html.escape(book)}/full.txt'>Complete book TXT</a> · <a href='/reader-plain/{html.escape(book)}/full.md'>Complete book Markdown</a></p><ol>{items}</ol>", encoding="utf-8")
        book_links.append(f'<li><a href="/reader-plain/{html.escape(book)}/">{html.escape(book)}</a> <small>{len(rows)}</small> <a href="/reader-plain/{html.escape(book)}/full.txt">full TXT</a></li>')
        if book == 'likutay-halachos' and lh18 is not None:
            lh18.add_historical_book_link(bdir / 'index.html')
    (OUT_DIR / "index.html").write_text(f"<!doctype html><meta charset=utf-8><title>ajew.org plain-text reader</title><meta name='description' content='Clean crawlable Hebrew and English Torah text from ajew.org for AI tools, search engines, researchers, and students.'><meta name='robots' content='index,follow'><link rel='sitemap' type='application/xml' href='/reader-plain/sitemap.xml'><h1>ajew.org plain-text reader</h1><p>Clean crawlable Hebrew/English text for AI tools, researchers, and students. Also available: <a href='/reader-plain/index.json'>JSON catalog</a>, <a href='/reader-plain/sitemap.xml'>XML sitemap</a>, <a href='/reader-plain/sitemap.txt'>plain sitemap</a>.</p><ol>{''.join(book_links)}</ol>", encoding="utf-8")
    # These noindex navigation views never enter entries, by_book or sitemaps.
    navigation_report = _navigation.write_legacy_navigation(OUT_DIR, entries, _navigation.book_labels(READER_DIR))
    # Catalog ordinals preserve duplicate provenance in the private build log only.
    print("Legacy plain navigation: " + json.dumps(navigation_report, ensure_ascii=False), file=sys.stderr)
    print(f"Built {len(entries)} plain reader teachings at {OUT_DIR}")


if __name__ == "__main__":
    main()
