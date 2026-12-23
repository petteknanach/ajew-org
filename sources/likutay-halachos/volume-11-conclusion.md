# Volume 11 conclusion: source and replay

Reader: `/reader/likutay-halachos/volume-11/conclusion/`.

This import starts at the `Tikun HaKlali` heading immediately after the English Volume 11 Karduner memorial and ends at the final Pettek facsimile. The admitted range is zero-based direct `w:body` children 1459–2010 inclusive of `LH 11 - English.docx`. The exact separate Hebrew DOCX ends with the Karduner memorial and back cover; it supplies no independent conclusion. The Hebrew printed in the English volume therefore remains the only text witness here. The Pettek is retained as a facsimile, with the source's English rendering still in its original location and a link back to it.

All 523 nonempty text paragraphs and the original JPEG are conserved in source order. The ten Psalms have 164 numbered Hebrew verses, each followed by its printed transliteration and English. Fifteen transliteration/translation pairs share a native Word paragraph; only its known separating line break is used to present the two roles separately. The opening prayers are paired only in their supplied transliteration and translation. Source notes, the two-item numbering, inline citations and prayer paragraph breaks remain; there are no DOCX footnote or endnote calls in this range. Empty print-spacing paragraphs and page layout are not reproduced. The four reading modes operate on the actual parallel spans and do not conceal single-language readings.

- Run `python3 scripts/import-lh11-conclusion.py <directory-with-final-DOCX-pair>` to verify both pinned DOCX inputs and the generated data/image bytes. Add `--write` only to regenerate those two outputs.
- After Astro builds the route, run `python3 scripts/verify-lh11-conclusion.py <English-DOCX> <dist-root> [--http <preview-origin>]` to compare every emitted source field in order directly against the English DOCX and check the facet markup, anchors and original image bytes.
