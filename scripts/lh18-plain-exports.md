# Volume 18 plain exports

`build-reader-plain-text.py` switches only the fifteen physical owners `likutay-halachos/part-3/halacha-66.json` through `halacha-80.json`. It joins their original bytes and the retained `/81` preimage to the Part 3 index, authenticates the existing `src/data/lh18-reader.json` projection and referenced media, checks for competing output claimants, and renders the selected formats before resetting any output directory. The previous authenticated publication writer and its Part 1 restriction are unchanged. A bounded build with no Part 3 directory does not select this lane.

- `/reader-plain/likutay-halachos/3/66/` through `/3/80/`: current TXT, Markdown, HTML, and structured JSON on the existing paths. HTML preserves source-member/call anchors and links to the native Reader targets; JSON retains typed records, exact bilingual coordinates, notes, and editorial layers. The Volume contents and the separately attributed supplement remain native links; the supplement text is not part of these numeric teaching exports.
- The original plain `#segment-*` fragments at `/66`–`/80` retain the old *plain* projection in a separately labelled HTML aside outside the current text. Their links point to their corresponding earlier native `#seg-*` context, not to new paragraphs. The four `/81` files are produced by the unchanged legacy writer, with their original text and fragments. They stay in the existing section catalog and sitemap; the LH book index links to `/81` separately as historical compatibility.
- The existing LH `full.txt`, `full.md`, and HTML book directory contain the fifteen Volume 18 sections once, contiguously at the end of Part 3, without `/81` in the book body or TOC. Other LH sections keep their relative sequence; the authenticated Part 1 order is not changed. The site's existing JSON catalog remains the structured section inventory. This does not introduce a standalone Volume 18-only aggregate, new plain supplement routes, or full-book HTML/JSON bodies.
- The fifteen current catalog entries carry the projection pin and hashes of all four section files. The native Reader advertises the section only when that entry is unique and all four served artifacts match. This distinguishes a current generation from a genuine earlier catalog or a mixed directory without changing export bodies, URLs, or legacy catalog rows. Whole-book files are not covered by this section manifest and are not advertised as current from these Reader pages.

## Bounded replay

```sh
PYTHONDONTWRITEBYTECODE=1 python3 scripts/test-lh18-plain-exports.py
# Authenticate independently against the exact frozen crosswalk as well:
PYTHONDONTWRITEBYTECODE=1 python3 scripts/test-lh18-plain-exports.py --crosswalk "$CROSSWALK_DIR/crosswalk.json"
```

The fixture uses genuine baseline Git blobs, including all 117 navigation donors. The successor runs as the actual CLI under the fixture root; separate mutations exercise its unchanged `main` with only input/output roots rebound and the complete existing output as the preservation witness. The optional crosswalk checks actual baseline output lengths and hashes in all four formats, the exact old IDs and matched bilingual source spans. No site build or live/native publication is implied. The archived `/80` and `/81` IDs `#seg-1`, `#seg-2`, `#seg-5`, and `#seg-7` are not served-baseline witnesses and are not invented as plain aliases.
