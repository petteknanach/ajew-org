# Rabbi Yisroel Karduner editions

## Volume 11 bilingual edition

`/reader/yisroel-karduner/2/` is the current edition. Its only source is the Karduner supplement of the final Volume 11 DOCX pair. `scripts/import-karduner-v11.py` contains the complete input SHA-256 pins and zero-based direct `w:body` child locators. The English span is 940–1458, the Hebrew 358–868. The web directory replaces the print contents field; page-layout elements outside the readable supplement are not part of the import. The source DOCX files are not copied into the site.

The 26 entries preserve per-source order. The two prefaces, nineteen letters and the recollections are aligned at their actual paragraph boundaries; the Hebrew rendering of the Yiddish portion of the Uman letter and the English editor's note remain separate. Entry 24 retains the original handwritten image, the 21-line Hebrew transcription from the English DOCX's Word table, and the original English translation and reading guide as separate blocks. The manuscript image is byte-identical in both DOCX files and is displayed once; the other seven original images retain their bytes and source placements. The 35 footnotes retain each exact live call and its bilingual note body; literal bracketed numbers are not converted into links.

Run `python3 scripts/import-karduner-v11.py <directory-with-final-DOCX-pair>` to check source admission, order, coverage, and every generated part-2 file byte. Add `--write` only to regenerate that owned directory. Run `python3 scripts/verify-karduner-reader.py --artifacts <built-public-root> --http <preview-origin>` after the site's plain, search, and Astro builds. The image-only back cover is not a plain-text or search document.

## 5782 Hebrew edition

`public/reader/yisroel-karduner/source.pdf` is the exact 72-page edition credited to עמותת ״מלא וגדיש״ (התשפ״ב), distributed under the filename `רבי ישראל קורדונר זיעא.pdf`.

The Hebrew/Yiddish transcription is separate from previous printings and Reader parallels. The reading order is front cover, dedications and edition credit, two numbered prefaces + nineteen letters, Rabbi Yisroel Ber Odesser’s recollections, and back cover. `pdfPages` retain physical page locators; for physical pages 3–71 subtract one for the printed folio. Repeated running heads and printed folios are represented by the section titles and the on-page source links, not copied into body paragraphs. Original front and back cover photos, including the images of the gravestone and the handwritten note, are retained as facsimiles. The photos are not alternate transcriptions.

For the interior, follow the right-to-left paint coordinates. The subset Narkisim `ToUnicode` table maps some vowel glyphs to spaces or other points, so their glyph identity in the embedded font takes precedence. Do not interpret paired fill/stroke instructions as doubled text. Honor the original note baselines and tie each of 35 footnotes to its own superscript. The superscript `1` after `תרגום` on physical page 8 has no matching footnote printed there; it is carried as an unpaired marker, not silently attributed to note 1 on page 16. Printed gaps and asides are not filled from parallel editions.

`complete-he.txt` is a UTF-8, page-located reading copy. No English text or translations were inferred.
