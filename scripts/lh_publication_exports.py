"""LH authenticated-publication plain exports; no legacy-context teaching fallback."""
import html
import json
from functools import lru_cache
from pathlib import Path


@lru_cache(maxsize=1)
def earlier_summary_bank():
    path = Path(__file__).resolve().parents[1] / 'src/data/lh6-9-earlier-summaries.json'
    return json.loads(path.read_text(encoding='utf8'))


def write_publication(out_dir, data, book, part, torah, source_url):
    publication = data["sourcePublication"]
    assert publication["schema"] == "lh-authenticated-publication-v1"
    volume10 = (str(part) == '2' and str(torah) in {'38','39','40','41','42','43','44'}
                and publication.get('volume') == 10 and publication.get('edition') == 'lh-volume-10-published-bilingual')
    volume11 = (str(part) == '2' and str(torah) in {'45','46','47','48'}
                and publication.get('volume') == 11 and publication.get('edition') == 'lh-volume-11-published-bilingual')
    whole_topics = str(part) == '2' and any(
        str(torah) in routes and publication.get('volume') == v
        and publication.get('edition') == f'lh-volume-{v}-finished-bilingual'
        for v, routes in ((6, {str(n) for n in range(1, 9)}), (7, {str(n) for n in range(9, 19)})))
    volume = publication.get('volume')
    volume89 = (str(part) == '2' and str(torah).isdigit() and
                ((volume == 8 and 19 <= int(torah) <= 28) or (volume == 9 and 29 <= int(torah) <= 37))
                and publication.get('edition') == f'lh-volume-{volume}-published-bilingual')
    volume1213 = (str(part) == '3' and str(torah).isdigit() and
                  ((volume == 12 and 1 <= int(torah) <= 7) or (volume == 13 and 8 <= int(torah) <= 13))
                  and publication.get('edition') == f'lh-volume-{volume}-published-bilingual')
    if book != 'likutay-halachos' or not (str(part) == '1' or whole_topics or volume89 or volume10 or volume11 or volume1213):
        raise ValueError('Unsupported LH publication route')
    multi = data.get("readerTransportVersion") == 2
    if not multi and (data.get("sourcePublications") or
                      publication.get("volume", 5) != 5 or
                      any(row.get("sourceRole") == "supplied_english_source_paragraph" for row in data["segments"])):
        raise ValueError("Unsupported LH source edition transport; no unqualified export fallback")
    publications = [publication, *(data.get("sourcePublications", []) if multi else [])]
    by_edition = {pub["edition"]: pub for pub in publications}
    if len(by_edition) != len(publications):
        raise ValueError("Duplicate LH source edition")
    segments = data["segments"]
    if multi and any(row.get("sourceEdition") not in by_edition for row in segments):
        raise ValueError("Unqualified LH export record")
    last = {(pub["edition"], unit["recordIndices"][-1]): unit
            for pub in publications for unit in pub["units"]}
    plain_url = f"/reader-plain/{book}/{part}/{torah}/"
    canonical = source_url or plain_url
    title = data["title"]
    hebrew_title = data.get("hebrewTitle", "")
    credit = "Current matched Volume 5 source edition; unchanged Reader material is identified separately. Translator notes and learning aids are editorial layers, not original teaching paragraphs."
    if multi:
        credit = "Supplied source editions: " + "; ".join(f"Likutay Halachos, Volume {pub['volume']}" for pub in publications) + ". Additional supplied English paragraphs retain their nonexclusive reference spans and qualifications; no Hebrew counterpart is manufactured. Source qualifications and editorial learning aids remain separate from original teaching. Earlier personal annotations were not migrated."
    if whole_topics or volume89 or volume10 or volume11 or volume1213:
        credit = f'Matched source edition: Likutay Halachos, Volume {publication["volume"]}. Bracketed references are not traditional item numbers. Notes and study aids are separate from the original teaching.'
    txt = [title, hebrew_title, "Source: https://ajew.org" + canonical, credit, ""]
    md = ["# " + title, hebrew_title, "Source: https://ajew.org" + canonical, credit, ""]
    rows = []
    toc = []
    previous_edition = None
    for segment in segments:
        owner = by_edition.get(segment.get("sourceEdition"))
        current = owner is not None
        if multi and len(publications) > 1 and segment["sourceEdition"] != previous_edition:
            boundary_owner = by_edition[segment["sourceEdition"]]
            boundary = f"Source edition: Likutay Halachos, Volume {boundary_owner['volume']} ({boundary_owner['edition']})"
            txt += [boundary, ""]
            md += ["## " + boundary, ""]
            rows.append(f'<section class="source-edition-boundary" data-source-edition="{html.escape(boundary_owner["edition"], quote=True)}"><h2>{html.escape(boundary)}</h2></section>')
            previous_edition = segment["sourceEdition"]
        role = segment.get("sourceRole", "")
        reference = segment.get("sourceReference")
        he = segment.get("he_nikud", segment.get("he", "")) if current else segment.get("he", "")
        en = segment.get("en", "")
        index = segment["index"]
        anchor = segment.get("canonicalAnchor") or f"segment-{index}"
        if multi and role == "supplied_english_source_paragraph":
            if (segment.get("exclusiveBilingualOwnerAsserted") is not False or
                    segment.get("editorialAid") is not False or he or not segment.get("sourceQualifications")):
                raise ValueError("Unsupported supplied-English export association")
            label = "Additional supplied English source paragraph — related references " + ", ".join(f"[{ref}]" for ref in segment["relatedReferences"])
            heading = 3
        elif current and role in ["unit_heading", "item_marker", "embedded_subheading"]:
            label = en or he
            heading = 2 if role == "unit_heading" else 3
        elif reference is not None:
            label = f"[{reference}]"
            heading = 3
        elif current:
            label = role.replace("_", " ").capitalize()
            heading = 3
        else:
            label = f"Unchanged Reader paragraph {index}"
            heading = 3
        structure = current and role in ["unit_heading", "item_marker", "embedded_subheading"]
        txt += ["HE:", he, "EN:", en, ""] if structure else [label, "HE:", he, "EN:", en, ""]
        md += ["#" * heading + " " + label, "HE:", he, ""] if structure and not whole_topics else ["#" * heading + " " + label, "HE:", he, "EN:", en, ""]
        rendered_en = html.escape(en)
        if volume89 and segment.get("sourceInlineLinks"):
            parts, cursor = [], 0
            for a, b, href in segment["sourceInlineLinks"]:
                if not cursor <= a < b <= len(en) or not href.startswith('/reader/likutay-halachos/2/'):
                    raise ValueError('Invalid V8–9 inline source link')
                parts.extend([html.escape(en[cursor:a]), f'<a href="{html.escape(href, quote=True)}">{html.escape(en[a:b])}</a>'])
                cursor = b
            rendered_en = ''.join(parts) + html.escape(en[cursor:])
        escaped_anchor = html.escape(anchor, quote=True)
        toc.append(f'<li><a href="#{escaped_anchor}">{html.escape(label)}</a></li>')
        body = [f'<section id="{escaped_anchor}" class="source-record" data-source-role="{html.escape(role, quote=True)}">',
                f'<h{heading}>{html.escape(label)}</h{heading}>',
                f'<div class="he" lang="he" dir="rtl">{html.escape(he)}</div>',
                f'<div class="en" lang="en" dir="ltr">{rendered_en}</div>' if not structure or whole_topics else ""]
        notes = ([*(owner or {}).get("sourceQualifications", []), *segment.get("translatorNotes", []), *segment.get("sourceQualifications", [])]
                 if multi else segment.get("translatorNotes", []))
        if volume1213:
            for language, parts in segment['parts'].items():
                for part_row in parts:
                    for image in part_row['images']:
                        href, caption = image['url'], image['title']
                        txt += [caption, 'https://ajew.org' + href, '']
                        md += [f'![{caption}](https://ajew.org{href})', '']
                        body.append(f'<figure lang="{language}" dir="auto"><a href="{html.escape(href)}"><img alt="{html.escape(caption)}" src="{html.escape(href)}"></a><figcaption>{html.escape(caption)}</figcaption></figure>')
        if notes:
            note_label = "Source qualifications — separate from the original teaching" if multi and not whole_topics else "Translator notes — separate from the original teaching"
            txt += [note_label]
            md += ["#### " + note_label]
            body.append(f'<aside class="translator-notes" aria-label="{html.escape(note_label if multi else "Translator notes", quote=True)}">')
            for note in notes:
                text = note["text"]
                txt += [text, ""]
                md += [text, ""]
                body.append(f'<p id="{html.escape(note["id"], quote=True)}" dir="auto">{html.escape(text)}</p>')
            body.append('</aside>')
        body.append('</section>')
        rows.append("\n".join(body))
        if (segment.get("sourceEdition"), index) not in last:
            continue
        unit = last[(segment.get("sourceEdition"), index)]
        aid_title = "Summary and study aids — " + unit["title"]
        txt += [aid_title, unit["editorialAttribution"], ""]
        md += ["## " + aid_title, unit["editorialAttribution"], ""]
        body = [f'<section class="editorial" id="{html.escape(unit["aidAnchor"], quote=True)}"><h2>{html.escape(aid_title)}</h2>',
                f'<p>{html.escape(unit["editorialAttribution"])}</p>']
        aids = [('text', item) for item in unit['editorialAids']] + [('diagram', item) for item in unit['diagrams']]
        if whole_topics or volume1213:
            aids.sort(key=lambda item: item[1]['p'])
        elif unit.get('aidOrder'):
            aids.sort(key=lambda item: item[1]['sourceParagraph'])
        for kind, diagram in aids:
            if kind == 'text':
                text = diagram['text']
                tag = 'h3' if 'Heading' in diagram['style'] or 'Subhead' in diagram['style'] else 'p'
                txt += [text, '']
                md += [('### ' if tag == 'h3' else '') + text, '']
                if volume1213 and diagram.get('table'):
                    table = diagram['table']
                    body.append('<div style="overflow:auto"><table style="border-collapse:collapse;text-align:center">')
                    for cells in table:
                        span = len(table[0]) if len(cells) == 1 else 1
                        body.append('<tr>' + ''.join(f'<td dir="auto" colspan="{span}" style="border:1px solid;padding:.5em;white-space:pre-line">{html.escape(cell)}</td>' for cell in cells) + '</tr>')
                    body.append('</table></div>')
                else:
                    body.append(f'<{tag}>{html.escape(text)}</{tag}>')
                continue
            url = "https://ajew.org" + diagram["url"]
            title_text = diagram["title"]
            attribution = diagram["attribution"]
            txt += [title_text, attribution, url, ""]
            md += [f'[{title_text}]({url})', attribution, ""]
            body.append(f'<figure id="{html.escape(diagram["id"], quote=True)}"><a href="{html.escape(diagram["url"], quote=True)}"><img loading="lazy" src="{html.escape(diagram["url"], quote=True)}" alt="{html.escape(title_text, quote=True)}"></a><figcaption>{html.escape(title_text)} — {html.escape(attribution)}</figcaption></figure>')
        body.append('</section>')
        rows.append("\n".join(body))
    earlier = earlier_summary_bank().get(str(torah), []) if whole_topics or volume89 else []
    if earlier:
        label = 'Earlier translator’s summaries'
        txt += [label, '']
        md += ['## ' + label, '']
        toc.append(f'<li><a href="#lh-earlier-summaries">{label}</a></li>')
        body = [f'<section class="editorial" id="lh-earlier-summaries"><h2>{label}</h2>']
        for group in earlier:
            txt += [group['title'], '', *group['paragraphs'], '']
            md += ['### ' + group['title'], '', *group['paragraphs'], '']
            body.append(f'<section id="{html.escape(group["id"], quote=True)}"><h3>{html.escape(group["title"])}</h3>')
            body.extend(f'<p>{html.escape(text)}</p>' for text in group['paragraphs'])
            body.append('</section>')
        rows.append(''.join(body) + '</section>')
    output = Path(out_dir) / book / str(part) / str(torah)
    output.mkdir(parents=True, exist_ok=True)
    (output / "index.txt").write_text("\n".join(txt) + "\n", encoding="utf8")
    (output / "index.md").write_text("\n".join(md) + "\n", encoding="utf8")
    raw = {"bookId": book, "part": str(part), "torah": str(torah), "title": title, "hebrewTitle": hebrew_title,
           "sourceUrl": source_url, "plainUrl": plain_url, "sourceQualification": credit,
           "sourcePublication": publication, "segments": segments}
    if multi:
        raw.update(readerTransportVersion=2, sourcePublications=data.get("sourcePublications", []))
    if earlier:
        raw['earlierTranslatorSummaries'] = earlier
    (output / "index.json").write_text(json.dumps(raw, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    # Keep the catalog source identity slashless; bind the served HTML before hashing.
    social = ''
    if volume1213:
        canonical = canonical.rstrip('/') + '/'
        social = f'<meta property="og:url" content="https://ajew.org{html.escape(canonical, quote=True)}">'
    page = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)} — Plain Text</title><link rel="canonical" href="https://ajew.org{html.escape(canonical, quote=True)}">{social}
<link rel="alternate" type="text/plain" href="{plain_url}index.txt"><link rel="alternate" type="text/markdown" href="{plain_url}index.md"><link rel="alternate" type="application/json" href="{plain_url}index.json">
<style>body{{font:1.05rem/1.75 system-ui,sans-serif;max-width:65rem;padding:1rem;margin:auto;color:#171717;background:white}}.he,.en,p{{white-space:pre-wrap;overflow-wrap:anywhere}}.he{{font-size:1.3rem}}.source-record,.editorial{{border-bottom:1px solid #777;padding:1rem 0;scroll-margin-top:1rem}}.translator-notes{{border-inline-start:3px solid #555;padding:.7rem}}figure{{margin:1rem 0}}img{{max-width:100%;height:auto}}a{{color:#163e80}}</style></head><body>
<header><h1>{html.escape(title)}</h1><p lang="he" dir="rtl">{html.escape(hebrew_title)}</p><p>{html.escape(credit)}</p><nav><a href="{html.escape(canonical, quote=True)}">Human reader</a> · <a href="index.txt">TXT</a> · <a href="index.md">Markdown</a> · <a href="index.json">JSON</a></nav></header>
<nav aria-label="Source contents"><ol>{''.join(toc)}</ol></nav><main>{''.join(rows)}</main></body></html>'''
    (output / "index.html").write_text(page, encoding="utf8")
    return {"bookId": book, "part": str(part), "torah": str(torah), "title": title, "hebrewTitle": hebrew_title,
            "url": plain_url, "sourceUrl": source_url, "segments": len(segments)}


def reading_order(rows, reader_dir):
    """Follow the authenticated LH part-one index, without renumbering routes."""
    index = json.loads((Path(reader_dir) / "likutay-halachos/part-1/index.json").read_text(encoding="utf8"))
    sequence = index.get("sourceReadingSequence")
    if sequence is None:
        return rows
    if not isinstance(sequence, list) or len(set(sequence)) != len(sequence):
        raise ValueError("Invalid LH source reading sequence")
    ranks = {str(number): rank for rank, number in enumerate(sequence)}
    for row in rows:
        if str(row["part"]) == "1" and str(row["torah"]) not in ranks:
            raise ValueError("LH export missing from source reading sequence")
    def key(row):
        part, torah = str(row['part']), str(row['torah'])
        if part == '1':
            return part, ranks[torah]
        if part == '2' and torah.isdecimal():
            return part, int(torah)
        return part, float('inf') if part == '2' else str(torah)

    return sorted(rows, key=key)
