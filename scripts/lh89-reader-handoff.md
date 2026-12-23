# Likutay Halachos Reader, Volumes 8–9

This import is scoped to Orach Chaim 2:3 and 2:4. It uses the current paired source books rather than the earlier Reader English or the earlier DOCX copies in `LH 08/09 - KDP/Source`. The canonical routes are `/reader/likutay-halachos/2/19`–`28` (V8) and `/reader/likutay-halachos/2/29`–`37` (V9). Neighboring `/2/18` and `/2/38` are not edited. The numbered markers restart at 100 in each book and are not traditional item numbers.

## Selected masters

Paths below are relative to `/mnt/c/Users/Pettek/Books - Revision Work/`. These are the exact DOCX inputs identified by the 484-page V8 and 508-page V9 hardcover binding evidence referenced by the Dec. 20 submission handoff. `MASTERS` and `PINS` in `import-lh89-reader.py` bind the individual files.

| Volume | Language | Exact path | SHA-256 |
| --- | --- | --- | --- |
| 8 | English | `LH 08-09 - KDP submission handoff 20261220/Volume 8 - English private production - spacing correction 0951def2.docx` | `676df58cdec28a732506382fbfcaafe04794c680471408b0a21d797c37520e25` |
| 8 | Hebrew | `LH 08-11 - Editable drafts - QA incomplete/LH 08 - Hebrew.docx` | `3aa30ddadc34a6cd95ed17352db7a18e71336c4aff3e5034c5fb8092b7225901` |
| 9 | English | `LH 09 - Private combined repair api-9-14/Run-20261218T085943Z-e7c77ad1/English Source.docx` | `6135caca3439c5e330df69dfaeba13dd33fa77ea9cff4aaf9c002ce5fd05c2d9` |
| 9 | Hebrew | `LH 09 - Direct native candidate api-9-14/Run-20261218T082420Z-f44fc274/Hebrew Source.docx` | `784396df9d4458116291dab4470f0b81a6a38b807e29ab9e1fc3cd551bdc4630` |

V8 evidence: `LH 08-09 - KDP submission handoff 20261220/Volume 8 - Current PDF binder/Current binding run 01/Binding.json`. V9 evidence: `LH 09 - Revised hardcover proof api-9-14/Binder/Binding.json`, linked by the local hardcover package and matched to the Dec. 20 submission intent's interior digest. The older Source directories supply the print marker witness CSV; their English DOCX bodies are not the latest (e.g. the current V8 [105] identifies the Seven Species verse, and current V9 [100] includes the source in Brachos).

## Boundaries

| Volume | Numeric routes | Source owners | Numbered spans by route |
| --- | --- | --- | --- |
| 8 | 19–23 | Blessing on Fruit 1–5 | 100–110, 111–124, 125–161, 162–212, 213–311 |
| 8 | 24–28 | Fragrance Blessing and Thanksgiving Blessing 1–5 | 312–325, 326–350, 351–379, 380–625, 626–667 |
| 9 | 29–32 | Thanksgiving Blessing 1, 2, 5, 6 | 100–119, 120–137, 138–165, 166–280 |
| 9 | 33–37 | Blessings on Seeing and Other Specific Blessings 1–5 | 281–284, 285–287, 288–291, 292–315, 316–366 |

V8 Fruit 6 and V9 Thanksgiving 3–4 are source notices pointing to existing teachings, not new route owners. The individual thanksgiving subsection stays inside V8 fragrance Halacha 4. The specific-blessings/dream preamble belongs to V9 seeing Halacha 5. Print front/back matter, running labels, fields outside the teachings and the incidental closing artwork are not teaching records. Unnumbered prose stays between the source references in book order, not falsely paired paragraph by paragraph. Earlier numeric JSON is byte-pinned and unmodified; old notes and links have a separate historical context. Overlap links use only exact Hebrew sequences and do not assert that old English selections are equivalent.

## Verification

From the sparse worktree:

```sh
python scripts/import-lh89-reader.py '/mnt/c/Users/Pettek/Books - Revision Work' --check
python scripts/test-lh89-reader.py '/mnt/c/Users/Pettek/Books - Revision Work'
```

`--artifacts <isolated-site-root>` also compares light catalogs, shards and all four hashed section exports. The bounded search run included both adjacent controls and passed coverage with no missing documents, language mismatches, or missing postings. The real section/export build wrote its catalog and section files; the final site-wide bookless navigation step requires unrelated owners absent from the bounded fixture. The shared Astro Reader component also rendered all 19 bound chapters in a scoped static build. Nothing was pushed or deployed.
