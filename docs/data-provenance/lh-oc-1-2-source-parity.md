# Likutay Halachos: OC 1–2 source parity (V4, V5, V10 and V11)

Baseline: `d91b6df79c10afe13dddd10987bd1aa3b7bebff1`. This audit verifies the selected book text against its Reader projection, not the accuracy of the translation against another recension. Other volumes were used only to identify the boundaries. All Word packages were read only.

## Index master witnesses

Paths are relative to the PC user's home. Hashes are SHA-256 of the actual Word files, not the PDF or projection.

| Volume | Word directory | Language and exact filename | SHA-256 |
| --- | --- | --- | --- |
| 4 | `Books - Publication Masters/Likutay Halachos/Volume 04/Word` | EN `Likutay Halachos ENGLISH Volume 4 - BILINGUAL ALIGNED FINAL.docx` | `59ad6b05d3fc8b5360cc932cacb2d936295783289d8243f64d27330e99a33051` |
| 4 | same | HE `Likutay Halachos HEBREW Volume 4 - FINAL JOIN READY FIXED V2.docx` | `df3709803d9a04298e6269fb1c566fae35eead2323ddb6279d4b57a146a15943` |
| 5 | `Books - Publication Masters/Likutay Halachos/Volume 05/Word` | EN `Likutay Halachos - Volume 5 - ENGLISH - FINAL INTERIOR.docx` | `7c0c628a4562d82675c611b11bda8358781d55b8c7a2c35eba4a485d3c4283c0` |
| 5 | same | HE `Likutay Halachos - Volume 5 - HEBREW - FINAL INTERIOR.docx` | `e2738b094b5175f8e273005a4bfa00d4446eafa3e31bf77f26bd6cb912d3d578` |
| 10 | `LikutayHalachos - KDP Publication/Volume 10 - Publication/Masters` | EN `LH 10 - English.docx` | `53462fba674d465e8e399cff05c357d09b58d4055593ec9045bd72a75846cb29` |
| 10 | same | HE `LH 10 - Hebrew.docx` | `fef93beb70aea0524572580aa3f61405d4c4e1d85144df4c58ee4773cda2fe74` |
| 11 | `Desktop/Likutay Halachos - Awaiting Review/Volume 11` | EN `LH 11 - English.docx` | `19c753d645772aa1e5c9b6b4560dfe1eb175dd38c07f598cb7df79784017dcb1` |
| 11 | same | HE `LH 11 - Hebrew.docx` | `e8025d055f78f15f306ef1a5bf3daf51423f5b11546a882f98d665741783c953` |

For V4/V5, the listed pairs are the selected teaching-body/numbering authorities; do not substitute similarly named private English revisions. The V4 private revision changes back matter (date and phonetics), and the V5 private revision changes a back-matter date; neither changes the selected teaching body. If the index requires a **printed folio** rather than a numbered book reference, verify it against the intended print edition separately. E.g. the V4 corrected, matched-gutters print artifact is `Books - Revision Work/Earlier volumes - Print 03 and 04/V04 - Binding restoration/LH 04 - 428pp - corrected - matched gutters.pdf`.

V11 English edition pin remains `a3130552b97cc463d3b3429dce7a906df0565dff37126850ef6d490e98dac92b`. For the index use the current desktop English master above: its Minuchos 29b [132] field `P135G11T0267` records page **45**. The older file cached 46; the printed PDF (physical p. 133) and Reader already give 45. In the direct English body the only visible text/style delta between those files was this cached digit. Package differences are not treated as an edition change: both witnesses separately replay the same Reader JSON and 12 diagrams byte for byte.

## Coverage and source checks

| Volume | Reader coverage | Audit |
| --- | --- | --- |
| 4 | `/1/57–60`, `/1/29–36`, `/1/38–43` (overlapping aliases; `/1/43` also carries V5) | Prayer Leader through Priestly Blessing 5. 17 units, 843 unique records, 614 shared [100]–[713]. Matched 818 EN and 800 HE physical Word paragraphs after removing recognized numbering prefixes. Both Hebrew paragraphs under [317] are present, including the unnumbered continuation. Preserved unnumbered source-basis lines, item markers, headings, cross-references, and nine explicitly English-only supplied fragments. `/1/38` retains its shared owner with `/1/36`. |
| 5 | `/1/43–56` | Falling on the Face 1 through Synagogue 6. 14 units, 447 unique records, 240 shared [100]–[339]. Matched both numbered series and Word body/heading text, plus all 111 translator notes at their stored nested paragraph ordinals. Kept the closing formula, unnumbered source matter, and legacy supplement; `/1/55` and `/1/56` share the same V5 owner rather than extending the book. |
| 10 | `/2/38–44` | Afternoon Prayer 1–7; embedded Evening Prayer [276]–[290] is followed by Afternoon Prayer 7 [291]–[303]. All 204 shared [100]–[303], unnumbered material, 15 images and 13 apparatus sections reproduce byte for byte. |
| 11 | `/2/45–48` | Evening Prayer 1–4 and Bedtime Shema 1–2; route `/2/48` owns the last three units. 101 shared intervals [100]–[184] and [187]–[202]. The two original referral notices between the runs stay unnumbered. The Hebrew and English completion formula is [202], not an omitted continuation. The six indexes and separate back matter are not teaching units. |

Part 1 starts at the Introduction and ends at Synagogue 6 in V5 (`/1/55`, alias `/1/56`); its 60 route IDs are not a source-order count of teachings. Part 2 starts with Business Conduct 1 (`/2/1`) and its last route is `/2/48`, ending with Bedtime Shema 2 in V11 despite the route's Evening Prayer title. No teaching after V11 belongs to Part 2. Both V12 Word title pages identify Orach Chaim 3:1, and Reader Part 3 opens with Shabbos 1 (`/3/1`).

V10: `python3 scripts/lh10-reader.py "$volume_10_publication_dir"`. V11: `python3 scripts/lh11-reader.py "$current_volume_11_word_dir" --current-english` (read-only), or run without that flag against the original pinned print pair. The original pinned pair also passes `python3 scripts/import-lh11-conclusion.py "$pinned_volume_11_word_dir"`. No Reader payload or Word text changes were indicated by the comparison.

## Reader apparatus follow-up

- V4 and V5 now have separate contents, front matter, and four devotional supplement pages each. `python3 scripts/import-lh45-supplements.py /mnt/c/Users/Pettek` verifies the projection without writing. The non-teaching corrections are limited to the pinned private-revision passages corroborated by the corrected print PDFs; the distinct quoted Pettek date is unchanged. Both source facsimiles match the existing V11 asset byte-for-byte.
- The 17 V4 and 14 V5 editorial study aids were checked against the current source paragraphs and remain separate from the page of Reader summaries. The summary lookup on V10/V11 routes no longer suppresses matching entries. The baseline summary catalog does not contain a separate V10 or V11 Reader summary to restore; the book study aids remain.
- Print indexes are intentionally not rendered in these volumes. Former V10 and V11 print-index paths redirect to their volume contents. The print apparatus remains available for source checks; teaching anchors and search catalogs are unchanged.
