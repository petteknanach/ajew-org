# Likutay Halachos V6–7 Reader source handoff

Bounds: only Part 2 routes 1–18. V6 ends with Hand-Washing 6, including the embedded fruit and fragrance headings; these do not take ownership of the standalone V8 blessings. V7 starts with Meal 1 and Breaking Bread 2 and ends with Grace after Meals and Final Waters 5. V8 starts at `/reader/likutay-halachos/2/19`, V9 at `/2/29` (same prefix); V10 starts at `/2/38`. Do not map by old Reader English. Preserve the traditional Commerce 3 lacuna, Hand-Washing 5 cross-reference, and V7 [237]–[240] repetition and accompanying translator note.

## Selected PC masters

Under `/mnt/c/Users/Pettek/Books - Revision Work/`:

- V6 `LH 06-07 - Whole topics/English/LH 06 - English.docx` and `LH 06-07 - Whole topics/Hebrew/LH 06 - Hebrew.docx`: the explicitly bound original content sources in `Print6/Handoff.json` (195 bilateral labels, [100]–[294], 8 owners). The later native proof Word derivatives have identical visible body/aid text and identical footnote texts and call locations after comparing by paragraph and character position rather than Word's reallocated footnote IDs. Use the original source diagram payloads. `KDP/Volume 6 - 424pp hardcover pair.json` records a locally verified corrected pair, not a successful replacement upload; the Reader uses the finished corrected source, not an assertion about the retail editions.
- V7 `LH 07 - KDP/Editable masters/LH 07 - English.docx` and `LH 07 - KDP/Editable masters/LH 07 - Hebrew.docx`: byte-identities in `Volume 7 - Delivery.json`, including the saved complete Hebrew subtitle before [110] (216 bilateral labels, [100]–[315], 10 owners). The selected masters, not pre-save `Source/` or review work, are the authority.

`Books - Publication Masters/Likutay Halachos/Volume 06/Word` is the earlier 442-page allocation: its [295]–[304] were transferred to V7 and have no current V6 occurrence. The current V7 witnesses on routes 9–10 are [100]–[109]. The earlier Reader annotation contexts retain their own keys and IDs, without equivating the old English to the current translation.

## Replay and projections

From the repository root, `python scripts/import-lh06-07-reader.py` replays and compares all 55 generated files after authenticating the four DOCX files. `--write` explicitly regenerates only that lane; replay is anchored to the requested base for old annotation context and updates the shared Part 2 index only at its 18 owned rows.

Each numbered interval preserves paragraph order on both source faces, exact bracket token and separator, vocalized Hebrew, English, and ordered notes. Unnumbered material is not forced into an exclusive bilingual correspondence; structural and one-language prose rows stay visible. Study-aid text and all 36 diagram PNGs stay in their own editorial layer. Hidden running-head fields, book front/back matter and print-only artifacts are not teaching rows. Plain HTML/TXT/Markdown/JSON exports include the notes and aids; light and sharded search index only the current teaching layer and use source-owned DOM IDs and match offsets.
